import { readDropshipProduct } from "@/lib/dropship";
import { appUrl } from "@/lib/hosts";
import { customerProducts } from "@/lib/customer-products";
import { cleanCountry } from "@/lib/destination-memory";
import { destinations, productParcel, validPostcode } from "@/lib/shipping-parcel";
import { getViewer } from "@/lib/viewer";
import { isObj } from "@/lib/untyped";

/**
 * Delivered price of a dropship sample to any destination, from live carrier
 * prices: quantity-tier goods + order-level processing + the live service + VAT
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
  const postcode = typeof body.postcode === "string" ? body.postcode.trim() : "";
  if (!product || !variant || !qty || !country || !destinations.includes(country)) return Response.json({ error: "bad request" }, { status: 400 });
  if ((body.postcode != null && typeof body.postcode !== "string") || !validPostcode(country, postcode)) return Response.json({ error: "postcode" }, { status: 422 });

  const data = (await customerProducts(supabase,{p_id:product})).data?.[0];
  const p = readDropshipProduct(data ?? null);
  if (!p || !isObj(data) || data.product_id !== product) return Response.json({ error: "product" }, { status: 404 });
  const v = p.variants.find((x) => x.id === variant && x.stockStatus !== "out");
  if (!v) return Response.json({ error: "variant" }, { status: 404 });

  if (v.stock != null && v.stock < qty) return Response.json({ error: "stock" }, { status:409 });

  // Parcel for qty pieces: weight scales; the box keeps its footprint and stacks.
  const raw = data as unknown as { dimensions_cm?: Record<string, number>; product?: { dimensions_cm?: Record<string, number> } };
  const box = raw.product?.dimensions_cm ?? raw.dimensions_cm ?? null;
  const packed = productParcel(p, box, country);
  if (!packed?.trial) return Response.json({ error: "restricted" }, { status: 409 });
  const parcel = {
    ...packed.trial,
    weightG: Math.max(1, (packed.trial.weightG || 1) * qty),
    heightCm: packed.trial.heightCm * qty,
    ...(postcode ? { postcode } : {}),
  };

  if (parcel.heightCm > 300 || parcel.weightG > 30000) return Response.json({error:"restricted"},{status:409});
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

    if (!quote) throw Error("Quote unavailable");
    type Totals = {serviceCode:string;shipping:number;subtotal:number;vat:number;total:number};
    type Prices = {ok:boolean;code?:string;goods:number;processing:number;sampleFee:number;expiresAt:string;options:Totals[]};
    const pricing = supabase as unknown as {rpc(name:"sample_checkout_prices", args:Record<string,unknown>):Promise<{data:Prices|null;error:unknown}>};
    const prices = await pricing.rpc("sample_checkout_prices",{p_variant:variant,p_qty:qty,p_quote:quote,p_country:country,p_postcode:postcode});
    if (prices.error || !prices.data?.ok) return Response.json({error:prices.data?.code==="STOCK"?"stock":"unavailable"},{status:409});
    const {goods,processing,sampleFee,expiresAt,options:breakdown}=prices.data;
    const live = (Array.isArray(options) ? options : [])
      .filter((o) => o.source === "live" && o.currency === "USD" && typeof o.serviceCode === "string" && Number.isSafeInteger(o.priceMinor) && (o.priceMinor as number) > 0)
      .sort((a, b) => (a.priceMinor as number) - (b.priceMinor as number));

    const totals = live.map(o=>{
      const price=breakdown.find(x=>x.serviceCode===o.serviceCode && x.shipping===o.priceMinor);
      if (!price) throw Error("Service price mismatch");
      const {subtotal,vat}=price;
      if(![goods,processing,sampleFee,price.shipping,subtotal,vat,price.total].every(n=>Number.isSafeInteger(n)&&n>=0)
          || subtotal!==goods+processing+sampleFee+price.shipping || price.total!==subtotal+vat)throw Error("Inconsistent sample total");
      return {
        serviceCode: o.serviceCode as string,
        serviceName: titles[o.serviceCode as string] ?? "Octopus Logistics",
        shipping: o.priceMinor as number,
        daysMin: Number.isSafeInteger(o.daysMin) ? (o.daysMin as number) : null,
        daysMax: Number.isSafeInteger(o.daysMax) ? (o.daysMax as number) : null,
        dutyTerms: o.dutyTerms === "DDP" || o.dutyTerms === "DAP" ? o.dutyTerms : null,
        subtotal, vat, total: subtotal + vat,
      };
    });

    return Response.json({
      expiresAt, quoteId: quote, title: p.title, variant: { id: v.id, label: [v.sku, v.options].filter(Boolean).join(" ") },
      qty, goods, processing, sampleFee, parcelG: parcel.weightG, postcode: postcode || null, country, options: totals,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "live" }, { status: 503 });
  }
}
