import type { Json } from "@/lib/database.types";
import { rpc } from "@/lib/rpc";

/**
 * Freight and landed cost per destination, for the merchant.
 *
 * The product page used to show one country at a time, because
 * `get_dropship_product` takes a single `p_country`. A merchant pricing a
 * listing wants to see the markets side by side — the same comparison the
 * design board shows — so this quotes each market through
 * `get_dropship_quote`, which returns the split the board asks for:
 * product, processing, shipping, billed weight and transit days.
 *
 * Two rules this file keeps:
 *
 * 1. **Never read `shipping_cost_cents` or `shipping_markup_pct`.** The
 *    backend adds those two keys only for staff, and a merchant must not see
 *    Octopus's carrier cost or its margin. They are not in `FreightQuote`, so
 *    they cannot reach a screen by accident.
 * 2. **A country with no rate card is said, not hidden.** The function
 *    answers `{ok:false, code:"NO_RATE_SET"}` where no card covers the lane;
 *    that becomes a visible "no rate loaded yet" row rather than a blank or,
 *    worse, a guessed figure.
 */

type Obj = { [key: string]: Json | undefined };

function isObj(v: Json | null | undefined): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function num(v: Json | undefined): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
function str(v: Json | undefined): string | null {
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
}

export type FreightPriced = {
  ok: true;
  country: string;
  method: string;
  /** Goods, at the merchant's price. */
  productCents: number | null;
  /** Pick, pack and packaging. */
  processingCents: number | null;
  /** What the merchant is charged to ship it. */
  shippingCents: number | null;
  /** Goods + processing + shipping, landed at the buyer's door. */
  totalCents: number | null;
  actualWeightG: number | null;
  volumetricWeightG: number | null;
  /** The weight the carrier bills: the greater of actual and volumetric, stepped. */
  billedWeightG: number | null;
  daysMin: number | null;
  daysMax: number | null;
  /** True when the lane has a remote-area fee that depends on the postcode. */
  remoteAreaFeeMayApply: boolean;
  dutiesLabel: string | null;
};

export type FreightUnpriced = {
  ok: false;
  country: string;
  method: string;
  /** "no_rate" is the ordinary case: nobody has loaded a card for this lane. */
  reason: "no_rate" | "error";
  message: string;
};

export type FreightQuote = FreightPriced | FreightUnpriced;

/** Shipping services to try per country. The cheapest priced one wins. */
export const METHODS = ["economy", "express"] as const;

function readQuote(country: string, method: string, data: Json | null): FreightQuote {
  if (!isObj(data)) return { ok: false, country, method, reason: "error", message: "No answer from the quote service." };

  if (data.ok !== true) {
    const code = str(data.code);
    return {
      ok: false,
      country,
      method,
      reason: code === "NO_RATE_SET" ? "no_rate" : "error",
      message: str(data.message) ?? "Could not be quoted.",
    };
  }

  return {
    ok: true,
    country: str(data.country) ?? country,
    method: str(data.shipping_method) ?? method,
    productCents: num(data.product_cents),
    processingCents: num(data.processing_cents),
    shippingCents: num(data.shipping_cents),
    totalCents: num(data.total_cents) ?? num(data.total_known_cents),
    actualWeightG: num(data.actual_weight_g),
    volumetricWeightG: num(data.volumetric_weight_g),
    billedWeightG: num(data.billed_weight_g),
    daysMin: num(data.days_min),
    daysMax: num(data.days_max),
    remoteAreaFeeMayApply: data.remote_area_fee_may_apply === true,
    dutiesLabel: str(data.duties_label),
    // shipping_cost_cents and shipping_markup_pct are deliberately not read.
  };
}

/**
 * Quote one variant into every country given, trying each service and keeping
 * the cheapest that prices. Countries with no card come back unpriced rather
 * than missing.
 */
export async function quoteCountries(
  supabase: Parameters<typeof rpc>[0],
  variantId: string,
  countries: readonly string[],
  opts: { qty?: number; incoterm?: string; methods?: readonly string[] } = {},
): Promise<FreightQuote[]> {
  const qty = Math.max(1, opts.qty ?? 1);
  const incoterm = opts.incoterm ?? "DDP";
  const methods = opts.methods ?? METHODS;

  const results = await Promise.all(
    countries.map(async (country) => {
      const tried = await Promise.all(
        methods.map(async (method) => {
          const { data, error } = await rpc(supabase, "get_dropship_quote", {
            p_variant_id: variantId,
            p_country: country,
            p_method: method,
            p_qty: qty,
            p_incoterm: incoterm,
          });
          if (error) {
            console.error(`[freight] ${country}/${method} failed:`, error.message);
            return { ok: false, country, method, reason: "error", message: error.message } as FreightQuote;
          }
          return readQuote(country, method, data);
        }),
      );

      const priced = tried.filter((q): q is FreightPriced => q.ok);
      if (priced.length > 0) {
        return priced.reduce((a, b) => ((b.totalCents ?? Infinity) < (a.totalCents ?? Infinity) ? b : a));
      }
      // Prefer the plain "no rate" answer over a transport error when both happened.
      return tried.find((q) => !q.ok && q.reason === "no_rate") ?? tried[0];
    }),
  );

  return results;
}
