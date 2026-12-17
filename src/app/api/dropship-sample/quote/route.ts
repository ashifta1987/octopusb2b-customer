import { readDropshipProduct } from "@/lib/dropship";
import { appUrl } from "@/lib/hosts";
import { rpc } from "@/lib/rpc";
import { cleanCountry, cleanPostcode } from "@/lib/destination-memory";
import { destinations, needsPostcode, productParcel, validPostcode } from "@/lib/shipping-parcel";
import { getViewer } from "@/lib/viewer";
import { isObj } from "@/lib/untyped";

/**
 * Delivered price of a dropship sample to any destination, from live carrier
 * prices: goods × qty + Octopus processing × qty + the live service + VAT
 * where the merchant's billing entity charges it. One ticket per call.
 */
const titles: Record<string, string> = {
  "OCT-SAV": "Octopus Saver", "OCT-ECO": "Octopus Economy", "OCT-STD": "Octopus Standard", "OCT-PRI": "Octopus Priority",
  "OCT-DIR": "Octopus Priority Direct", "OCT-SEL": "Octopus Priority Select", "OCT-LGT": "Octopus Light Parcel",
  "OCT-PKT": "Octopus Tracked Packet", "OCT-PEX": "Octopus Postal Express", "OCT-PEM": "Octopus Postal Economy",
};

type Body = { product?: unknown; variant?: unknown; qty?: unknown; country?: unknown; postcode?: unknown };

export async function POST(request: Request) {
  const { user, orgIds, supabase } = await getViewer();
  if (!user) return Response.json({ error: "sign-in" }, { status: 401 });
  if (orgIds.length !== 1) return Response.json({ error: "company" }, { status: 403 });

  let body: Body;
  try { body = (await request.json()) as Body; } catch { return Response.json({ error: "bad request" }, { status: 400 }); }
  const product = typeof body.product === "string" && /^[0-9a-f-]{36}$/i.test(body.product) ? body.product : null;
  const variant = typeof body.variant === "string" && /^[0-9a-f-]{36}$/i.test(body.variant) ? body.variant : null;
  const qty = typeof body.qty === "number" && [1, 2, 3].includes(body.qty) ? body.qty : null;
  const country = cleanCountry(typeof body.country === "string" ? body.country : null);
  const postcode = cleanPostcode(typeof body.postcode === "string" ? body.postcode : "");
  if (!product || !variant || !qty || !country || !destinations.includes(country)) return Response.json({ error: "bad request" }, { status: 400 });
  if (needsPostcode(country) && !validPostcode(country, postcode)) return Response.json({ error: "postcode" }, { status: 422 });

  // The product RPC needs a market with a route to answer; use the chosen one
  // when it has routes, else the first that does. Prices below are live anyway.
  const { data: countries } = await rpc(supabase, "get_dropship_countries");
  const served = (countries ?? []).filter((c) => c.has_active_routes).map((c) => c.country);
  const loadCountry = served.includes(country) ? country : served[0];
  if (!loadCountry) return Response.json({ error: "unavailable" }, { status: 503 });
  const { data } = await rpc(supabase, "get_dropship_product", { p_country: loadCountry, p_product_id: product });
  const p = readDropshipProduct(data);
  if (!p || !isObj(data) || data.product_id !== product) return Response.json({ error: "product" }, { status: 404 });
  const v = p.variants.find((x) => x.id === variant && x.stockStatus !== "out");
  if (!v) return Response.json({ error: "variant" }, { status: 404 });

  const rows = p.allRoutes.length ? p.allRoutes : p.routes;
  const goodsCandidates = [...rows.map((r) => r.productCents), v.priceCents].filter((n): n is number => n != null);
  const goods = goodsCandidates.length ? Math.min(...goodsCandidates) : null;
  const procCandidates = rows.map((r) => r.processingCents).filter((n): n is number => n != null);
  const processing = procCandidates.length ? Math.min(...procCandidates) : 0;
  if (goods == null) return Response.json({ error: "price" }, { status: 409 });

  // Parcel for qty pieces: weight scales; the box keeps its footprint and stacks.
  const raw = data as unknown as { dimensions_cm?: Record<string, number>; product?: { dimensions_cm?: Record<string, number> } };
  const box = raw.product?.dimensions_cm ?? raw.dimensions_cm ?? null;
  const packed = productParcel(p, box, country);
  if (!packed?.trial) return Response.json({ error: "restricted" }, { status: 409 });
  const parcel = {
    ...packed.trial,
    weightG: Math.max(1, (packed.trial.weightG || 1) * qty),
    heightCm: Math.min(300, Math.max(1, packed.trial.heightCm * qty)),
    ...(postcode ? { postcode } : {}),
  };

  try {
    const db = supabase as unknown as { rpc: (name: "issue_shipping_trial") => Promise<{ data: string | null; error: unknown }> };
    const { data: ticket, error } = await db.rpc("issue_shipping_trial");
    if (error || !ticket) throw Error();
    if (ticket === "verification") return Response.json({ error: "verification" }, { status: 403 });
    if (ticket === "limited") return Response.json({ error: "limited" }, { status: 429 });

    const r = await fetch(appUrl("hq", "/api/v1/shipping-trial"), {
      method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(25000), body: JSON.stringify({ ticket, parcel }),
    });
    if (!r.ok) return Response.json({ error: "live" }, { status: 503 });
    const { options, quoteId } = (await r.json()) as { quoteId?: unknown; options?: { serviceCode?: unknown; priceMinor?: unknown; currency?: unknown; source?: unknown; daysMin?: unknown; daysMax?: unknown; dutyTerms?: unknown }[] };
    const quote = typeof quoteId === "string" && /^[0-9a-f-]{36}$/i.test(quoteId) ? quoteId : null;

    // Flat sample fee per order, set in HQ.
    const feeRpc = supabase as unknown as { rpc: (name: "dropship_sample_fee_cents") => Promise<{ data: number | null }> };
    const sampleFee = Math.max(0, Number((await feeRpc.rpc("dropship_sample_fee_cents")).data ?? 0) || 0);
    const live = (Array.isArray(options) ? options : [])
      .filter((o) => o.source === "live" && o.currency === "USD" && typeof o.serviceCode === "string" && Number.isSafeInteger(o.priceMinor) && (o.priceMinor as number) > 0)
      .sort((a, b) => (a.priceMinor as number) - (b.priceMinor as number));

    // VAT as the merchant's billing entity applies it (UAE entity → UAE VAT rules).
    const { data: entity } = await rpc(supabase, "current_legal_entity_id", { p_at: new Date().toISOString() });
    const totals = await Promise.all(live.map(async (o) => {
      const subtotal = goods * qty + processing * qty + sampleFee + (o.priceMinor as number);
      let vat = 0;
      if (entity) {
        const t = (await rpc(supabase, "compute_uae_vat", { p_entity: entity, p_org: orgIds[0], p_subtotal_cents: subtotal })).data?.[0];
        if (t && Number.isSafeInteger(t.vat_cents) && t.total_cents === subtotal + t.vat_cents) vat = t.vat_cents;
      }
      return {
        serviceCode: o.serviceCode as string,
        serviceName: titles[o.serviceCode as string] ?? "Octopus Logistics",
        shipping: o.priceMinor as number,
        daysMin: Number.isSafeInteger(o.daysMin) ? (o.daysMin as number) : null,
        daysMax: Number.isSafeInteger(o.daysMax) ? (o.daysMax as number) : null,
        dutyTerms: o.dutyTerms === "DDP" || o.dutyTerms === "DAP" ? o.dutyTerms : null,
        subtotal, vat, total: subtotal + vat,
      };
    }));

    return Response.json({
      quoteId: quote, title: p.title, variant: { id: v.id, label: [v.sku, v.options].filter(Boolean).join(" ") },
      qty, goods, processing, sampleFee, parcelG: parcel.weightG, postcode: postcode || null, country, options: totals,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "live" }, { status: 503 });
  }
}
