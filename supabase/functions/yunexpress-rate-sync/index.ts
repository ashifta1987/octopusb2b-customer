/**
 * YunExpress rate sync — fills `shipping_rate_cards` from the carrier's own API.
 *
 * WHY THIS IS A FIT, NOT A DOWNLOAD
 *
 * The YunExpress API (spec 2026-10-27) has no "download my rate card" call.
 * Its only pricing endpoint is 2.4 Quotation Query:
 *
 *   GET {ADDR}/api/Freight/GetPriceTrial
 *       ?CountryCode=GB&Weight=0.125&Length=1&Width=1&Height=1&PackageType=1
 *
 * which answers "what does THIS parcel to THIS country cost", per service.
 * `shipping_rate_cards` stores a formula instead:
 *
 *   shipping = (base_cents + ceil(weight_g / step_g) * per_100g_cents)
 *              * (10000 + fuel_surcharge_bp) / 10000
 *
 * So the only way to fill the table from this API is to quote several weights
 * on a lane and derive the line through them. YunExpress normally prices as
 * first-weight plus additional-weight per step, which is exactly this shape —
 * but some lanes use weight bands, where a line fitted through two points is
 * wrong in between. A wrong card does not fail loudly: it quietly underprices
 * freight and merchants sell at a loss.
 *
 * Hence the rules below, which matter more than the code:
 *
 *   1. SAMPLE, THEN VERIFY. Every lane is quoted at several weights, the line
 *      is fitted by least squares, and the fit is then checked back against
 *      every sample. A lane whose prediction misses by more than the tolerance
 *      is REJECTED and reported — never published as an approximation.
 *   2. PROPOSE, DO NOT PUBLISH. Rows go in through `save_rate_card_import`,
 *      which leaves a proposal for a human to approve with
 *      `approve_rate_card_import`. These numbers decide what merchants are
 *      charged; nothing here goes live on its own.
 *   3. ONE CURRENCY, ONE RATE, SET IN ADMIN. The YunExpress account is billed
 *      in RMB, so quotes come back in CNY while `shipping_rate_cards` stores
 *      US cents. The conversion uses the platform's *approved* rate — the
 *      newest `fx_rates` row with source 'manual' and effective_from in the
 *      past, which is what Admin → Currency sets through `set_fx_rate()` with
 *      step-up and an audit entry. Deliberately NOT a secret of this
 *      function's own: finance changes the rate in one place and this follows,
 *      rather than the two drifting apart silently. Reference rates (the daily
 *      comparison job) are ignored — billing never uses those. No approved
 *      rate, or one outside a sane band, aborts the run; so does any currency
 *      that is neither USD nor CNY. The rate used is stamped on the import so
 *      you can always see what a card was priced at.
 *   4. FOLD FUEL IN, SET THE SURCHARGE TO ZERO. TotalFee already contains
 *      FuelFee, registration and sundry fees. Fitting against TotalFee and
 *      also setting fuel_surcharge_bp would charge fuel twice.
 *
 * Credentials come from secrets and are never logged:
 *   YUNEXPRESS_BASE_URL          the ADDR the business manager gave you
 *   YUNEXPRESS_CUSTOMER_NUMBER   customer number
 *   YUNEXPRESS_API_SECRET        ApiSecret
 * The CNY/USD rate is NOT a secret here: it comes from fx_rates, set in
 * Admin → Currency, so finance owns it in one place.
 * Auth is `Authorization: Basic base64("<customer>&<secret>")` (spec 1.3/1.4).
 *
 * Invoke with {"dry_run": true} to see what it would propose without writing anything.
 */

import { createClient } from "jsr:@supabase/supabase-js@2";

// ---------------------------------------------------------------- config

/** Weights to quote per lane, in grams. Spread across the range merchants use. */
const SAMPLE_WEIGHTS_G = [100, 300, 600, 1000, 2000];

/** A fitted line must predict every sample within this much to be trusted. */
const TOLERANCE_CENTS = 2;
const TOLERANCE_FRACTION = 0.01;

/** Parcel dimensions sent with every quote, so the carrier does not apply a
 *  volumetric weight that varies between samples and breaks the fit. */
const BOX = { Length: 1, Width: 1, Height: 1 };

const CARRIER = "yunexpress";

/** Plausible yuan-to-the-dollar band. Outside this, assume a typo, not a rate. */
const CNY_PER_USD_MIN = 3;
const CNY_PER_USD_MAX = 15;

/** PackageType from the spec: 1 = with electricity, 0 = general cargo. */
const PACKAGE_TYPES = [
  { packageType: 1, allowsBattery: true },
  { packageType: 0, allowsBattery: false },
] as const;

/** Carrier service name → the method vocabulary this database already uses. */
function methodFor(name: string): "economy" | "standard" | "express" | null {
  const s = name.toLowerCase();
  if (/(express|priority|premium|fast|expedit)/.test(s)) return "express";
  if (/(economy|economic|saver|slow)/.test(s)) return "economy";
  if (/(standard|direct line|special line|registered)/.test(s)) return "standard";
  return null;
}

// ---------------------------------------------------------------- types

type Quotation = {
  Code?: string;
  CName?: string;
  EName?: string;
  TotalFee?: number;
  ShippingFee?: number;
  DeliveryDays?: string | null;
  Currency?: string | null;
  Remark?: string | null;
};

type Sample = { steps: number; totalCents: number };

type LaneReject = { country: string; service: string; reason: string };

// ---------------------------------------------------------------- helpers

function authHeader(customer: string, secret: string): string {
  return "Basic " + btoa(`${customer}&${secret}`);
}

/**
 * Quoted amount → US cents.
 *
 * `cnyPerUsd` is yuan to the dollar, so USD = CNY / rate. Returns null when a
 * CNY quote arrives with no rate configured, which the caller turns into an
 * aborted run rather than a guess.
 */
function toUsdCents(amount: number, currency: string, cnyPerUsd: number | null): number | null {
  if (currency === "USD") return Math.round(amount * 100);
  if (currency === "CNY" || currency === "RMB") {
    if (cnyPerUsd == null) return null;
    return Math.round((amount / cnyPerUsd) * 100);
  }
  return null;
}

/** Steps the backend will bill: ceil(weight / step_g), matching the SQL. */
function stepsFor(weightG: number, stepG: number): number {
  return Math.ceil(weightG / stepG);
}

/**
 * Least-squares fit of totalCents = base + perStep * steps.
 * Returns whole cents, because the column is a bigint of cents.
 */
function fitLine(samples: Sample[]): { baseCents: number; perStepCents: number } | null {
  const n = samples.length;
  if (n < 2) return null;
  const sx = samples.reduce((a, s) => a + s.steps, 0);
  const sy = samples.reduce((a, s) => a + s.totalCents, 0);
  const sxx = samples.reduce((a, s) => a + s.steps * s.steps, 0);
  const sxy = samples.reduce((a, s) => a + s.steps * s.totalCents, 0);
  const denom = n * sxx - sx * sx;
  if (denom === 0) return null;
  const perStep = (n * sxy - sx * sy) / denom;
  const base = (sy - perStep * sx) / n;
  if (!Number.isFinite(perStep) || !Number.isFinite(base)) return null;
  const perStepCents = Math.round(perStep);
  const baseCents = Math.round(base);
  if (perStepCents < 0 || baseCents < 0) return null;
  return { baseCents, perStepCents };
}

/** Does the fitted line reproduce every sample closely enough to publish? */
function fitHolds(samples: Sample[], fit: { baseCents: number; perStepCents: number }): string | null {
  for (const s of samples) {
    const predicted = fit.baseCents + fit.perStepCents * s.steps;
    const diff = Math.abs(predicted - s.totalCents);
    const allowed = Math.max(TOLERANCE_CENTS, s.totalCents * TOLERANCE_FRACTION);
    if (diff > allowed) {
      return `priced ${(s.totalCents / 100).toFixed(2)} at ${s.steps} steps but the line says ${(predicted / 100).toFixed(2)} — this lane is not a flat base-plus-step rate, so it cannot be stored as one`;
    }
  }
  return null;
}

/** "7-10", "7 to 10 working days", "10" → {min, max}. */
function parseDays(raw: string | null | undefined): { min: number; max: number } | null {
  if (!raw) return null;
  const nums = String(raw).match(/\d+/g);
  if (!nums || nums.length === 0) return null;
  const min = Number.parseInt(nums[0], 10);
  const max = nums.length > 1 ? Number.parseInt(nums[1], 10) : min;
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max < min || max > 180) return null;
  return { min, max };
}

async function getQuotes(
  base: string,
  auth: string,
  country: string,
  weightG: number,
  packageType: number,
): Promise<Quotation[]> {
  const url = new URL("/api/Freight/GetPriceTrial", base);
  url.searchParams.set("CountryCode", country);
  url.searchParams.set("Weight", (weightG / 1000).toFixed(3));
  url.searchParams.set("Length", String(BOX.Length));
  url.searchParams.set("Width", String(BOX.Width));
  url.searchParams.set("Height", String(BOX.Height));
  url.searchParams.set("PackageType", String(packageType));

  const res = await fetch(url, {
    headers: { Accept: "application/json", Authorization: auth },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`GetPriceTrial ${country}/${weightG}g returned HTTP ${res.status}`);

  const body = await res.json();
  // Spec 3.2: "0000" is success; anything else carries a Message.
  if (body?.Code && body.Code !== "0000") {
    throw new Error(`GetPriceTrial ${country}: ${body.Code} ${body.Message ?? ""}`.trim());
  }
  return Array.isArray(body?.Items) ? (body.Items as Quotation[]) : [];
}

// ---------------------------------------------------------------- main

Deno.serve(async (req) => {
  const started = Date.now();
  let payload: { dry_run?: boolean; countries?: string[]; note?: string } = {};
  try {
    payload = await req.json();
  } catch {
    // no body is fine — defaults apply
  }
  const dryRun = payload.dry_run !== false; // safe default: propose nothing unless asked

  const baseUrl = Deno.env.get("YUNEXPRESS_BASE_URL");
  const customer = Deno.env.get("YUNEXPRESS_CUSTOMER_NUMBER");
  const secret = Deno.env.get("YUNEXPRESS_API_SECRET");

  if (!baseUrl || !customer || !secret) {
    return Response.json(
      {
        ok: false,
        error: "NOT_CONFIGURED",
        message:
          "Set YUNEXPRESS_BASE_URL, YUNEXPRESS_CUSTOMER_NUMBER and YUNEXPRESS_API_SECRET as function secrets first. Nothing was called.",
      },
      { status: 400 },
    );
  }

  // Yuan to the dollar. Required once any lane quotes in CNY, which this
  // RMB-billed account does.
  // The base URL must be a web address. Checked before any use and NEVER
  // echoed: if a secret was pasted into this field by mistake, `new URL()`
  // would put that value into its error text, and from there into this
  // response and the import's error list.
  let baseOk = false;
  try {
    const u = new URL(baseUrl);
    baseOk = (u.protocol === "http:" || u.protocol === "https:") && u.hostname.includes(".");
  } catch {
    baseOk = false;
  }
  if (!baseOk) {
    return Response.json(
      {
        ok: false,
        error: "BASE_URL_INVALID",
        message:
          "YUNEXPRESS_BASE_URL is not a web address (it should start with http:// or https://). Its value is not shown here on purpose. Nothing was called.",
      },
      { status: 400 },
    );
  }
  if (baseUrl.trim() === secret.trim()) {
    return Response.json(
      {
        ok: false,
        error: "SECRETS_IDENTICAL",
        message: "YUNEXPRESS_BASE_URL and YUNEXPRESS_API_SECRET hold the same value — one was pasted into the wrong field. Nothing was called.",
      },
      { status: 400 },
    );
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // The approved rate, as Admin → Currency set it. 'manual' only: a
  // 'reference' row is the daily comparison and billing never uses it.
  const { data: fxRows, error: fxErr } = await supabase
    .from("fx_rates")
    .select("rate, effective_from")
    .eq("source", "manual")
    .lte("effective_from", new Date().toISOString())
    .order("effective_from", { ascending: false })
    .limit(1);
  if (fxErr) {
    return Response.json(
      { ok: false, error: "FX_READ_FAILED", message: `Could not read the approved rate: ${fxErr.message}` },
      { status: 500 },
    );
  }
  const cnyPerUsd = fxRows?.[0] ? Number(fxRows[0].rate) : null;
  if (cnyPerUsd != null && (!Number.isFinite(cnyPerUsd) || cnyPerUsd < CNY_PER_USD_MIN || cnyPerUsd > CNY_PER_USD_MAX)) {
    return Response.json(
      {
        ok: false,
        error: "FX_RATE_IMPLAUSIBLE",
        message: `The approved rate is ${cnyPerUsd} CNY per USD, outside the sane band of ${CNY_PER_USD_MIN} to ${CNY_PER_USD_MAX}. Fix it on Admin → Currency before syncing — a slipped decimal here misprices every lane.`,
      },
      { status: 400 },
    );
  }

  // Which lanes to sync: the countries this platform says it supports.
  let countries = payload.countries?.map((c) => c.toUpperCase());
  if (!countries || countries.length === 0) {
    const { data } = await supabase
      .from("site_settings")
      .select("value")
      .eq("key", "dropship.supported_countries")
      .limit(1);
    const raw = data?.[0]?.value;
    countries = Array.isArray(raw) ? raw.map((c: unknown) => String(c).toUpperCase()) : [];
  }
  if (countries.length === 0) {
    return Response.json({ ok: false, error: "NO_COUNTRIES", message: "No supported countries to sync." }, { status: 400 });
  }

  const auth = authHeader(customer, secret);
  const rows: Record<string, unknown>[] = [];
  const rejected: LaneReject[] = [];
  const chosen = new Map<string, { perStepCents: number; packageType: number }>();

  for (const country of countries) {
    for (const { packageType, allowsBattery } of PACKAGE_TYPES) {
      // Quote every sample weight for this lane, keeping services by code.
      const byService = new Map<string, { q: Quotation; samples: Sample[] }>();
      let laneFailed: string | null = null;

      for (const weightG of SAMPLE_WEIGHTS_G) {
        let items: Quotation[];
        try {
          items = await getQuotes(baseUrl, auth, country, weightG, packageType);
        } catch (err) {
          laneFailed = err instanceof Error ? err.message : String(err);
          break;
        }

        for (const q of items) {
          const code = (q.Code ?? "").trim();
          const total = typeof q.TotalFee === "number" ? q.TotalFee : null;
          if (!code || total == null) continue;

          const currency = (q.Currency ?? "").toUpperCase() || (cnyPerUsd != null ? "CNY" : "USD");
          const totalCents = toUsdCents(total, currency, cnyPerUsd);
          if (totalCents == null) {
            return Response.json(
              {
                ok: false,
                error: currency === "CNY" || currency === "RMB" ? "FX_RATE_MISSING" : "CURRENCY_UNSUPPORTED",
                message:
                  currency === "CNY" || currency === "RMB"
                    ? `${country} service ${code} quoted in ${currency}, and no approved exchange rate is set. Set one on Admin → Currency (CNY per USD) and run again. Nothing was saved.`
                    : `${country} service ${code} quoted in ${currency}, which this sync cannot convert. Nothing was saved.`,
              },
              { status: 400 },
            );
          }

          const entry = byService.get(code) ?? { q, samples: [] };
          entry.q = q;
          entry.samples.push({ steps: stepsFor(weightG, 100), totalCents });
          byService.set(code, entry);
        }
      }

      if (laneFailed) {
        rejected.push({ country, service: `PackageType ${packageType}`, reason: laneFailed });
        continue;
      }

      for (const [code, { q, samples }] of byService) {
        const name = q.EName || q.CName || code;
        const method = methodFor(name);
        if (!method) {
          rejected.push({ country, service: code, reason: `"${name}" does not map to economy, standard or express — add it to methodFor()` });
          continue;
        }
        if (samples.length < SAMPLE_WEIGHTS_G.length) {
          rejected.push({ country, service: code, reason: "not quoted at every sample weight, so the rate could not be fitted" });
          continue;
        }

        const fit = fitLine(samples);
        if (!fit) {
          rejected.push({ country, service: code, reason: "the samples do not form a usable base-plus-step rate" });
          continue;
        }
        const bad = fitHolds(samples, fit);
        if (bad) {
          rejected.push({ country, service: code, reason: bad });
          continue;
        }

        const days = parseDays(q.DeliveryDays);
        if (!days) {
          rejected.push({ country, service: code, reason: `no usable transit time (DeliveryDays was ${JSON.stringify(q.DeliveryDays)})` });
          continue;
        }

        // The table is keyed carrier|method|country, so a lane holds ONE row.
        // Where both a battery and a general service map to the same method,
        // keep the dearer: it is the one that covers every product, and
        // underpricing a battery parcel is the costly mistake.
        const key = `${CARRIER}|${method}|${country}`;
        const existing = chosen.get(key);
        if (existing && existing.perStepCents >= fit.perStepCents) continue;

        const row = {
          carrier_code: CARRIER,
          method,
          carrier_service_code: code,
          country,
          service_label: name.slice(0, 120),
          base_cents: fit.baseCents,
          per_100g_cents: fit.perStepCents,
          step_g: 100,
          max_weight_g: 30000,
          volumetric_divisor: 5000,
          days_min: days.min,
          days_max: days.max,
          allows_battery: allowsBattery,
          allows_liquid: false,
          allows_magnet: false,
          allows_powder: false,
          // TotalFee already includes fuel; see rule 4 at the top.
          fuel_surcharge_bp: 0,
        };

        const at = rows.findIndex(
          (r) => r.carrier_code === CARRIER && r.method === method && r.country === country,
        );
        if (at >= 0) rows[at] = row;
        else rows.push(row);
        chosen.set(key, { perStepCents: fit.perStepCents, packageType });
      }
    }
  }

  const summary = {
    ok: true,
    dry_run: dryRun,
    countries: countries.length,
    cny_per_usd: cnyPerUsd,
    rows_fitted: rows.length,
    lanes_rejected: rejected.length,
    rejected,
    rows,
    took_ms: Date.now() - started,
  };

  if (dryRun || rows.length === 0) {
    return Response.json({
      ...summary,
      message:
        rows.length === 0
          ? "Nothing could be fitted — see rejected."
          : "Dry run: nothing was saved. Call again with {\"dry_run\": false} to submit this as an import proposal.",
    });
  }

  // Propose, never publish. A human approves with approve_rate_card_import.
  const { data, error } = await supabase.rpc("save_rate_card_import", {
    // Every argument is required — the function declares no defaults.
    p_id: null,
    // The lanes this import supersedes: exactly the ones it carries, so an
    // approval replaces those rate cards and leaves every other lane alone.
    p_replace_keys: [...new Set(rows.map((r) => `${r.carrier_code}|${r.method}|${r.country}`))],
    p_source: "yunexpress-api",
    p_file_name: null,
    p_column_map: {
      derived_from: "GetPriceTrial",
      sample_weights_g: SAMPLE_WEIGHTS_G,
      cny_per_usd: cnyPerUsd,
    },
    p_rows: rows,
    p_errors: rejected,
    p_rows_in_file: rows.length,
    p_note:
      payload.note ??
      `Fitted from ${SAMPLE_WEIGHTS_G.length} sampled weights per lane on ${new Date().toISOString().slice(0, 10)}. Fuel is inside base/per-100g; fuel_surcharge_bp is 0.${
        cnyPerUsd != null
          ? ` Converted from CNY at the approved rate of ${cnyPerUsd} yuan to the dollar — re-run after finance changes it on Admin → Currency.`
          : ""
      }`,
    p_submit: true,
  });

  if (error) {
    return Response.json({ ...summary, ok: false, error: "SAVE_FAILED", message: error.message }, { status: 500 });
  }

  return Response.json({
    ...summary,
    import: data,
    message:
      "Submitted as an import proposal. Review it, then approve with approve_rate_card_import to make these rates live.",
  });
});
