import "server-only";
import { parseTrial } from "@/lib/shipping-parcel";
import { getUser } from "@/lib/viewer";
import { createClient } from "@/lib/supabase/server";
import { appUrl } from "@/lib/hosts";

/**
 * Live prices for a page of catalogue cards in one request.
 *
 * Mirrors /api/shipping-trial but spends ONE ticket for up to 24 parcels and
 * returns only what a card needs: the cheapest live service per product.
 * Same service-name mapping as the single-parcel route, so merchants never
 * see a carrier name.
 */
const MAX_ITEMS = 24;

const titles: Record<string, string> = {
  "OCT-SAV": "Octopus Saver",
  "OCT-ECO": "Octopus Economy",
  "OCT-STD": "Octopus Standard",
  "OCT-PRI": "Octopus Priority",
  "OCT-DIR": "Octopus Priority Direct",
  "OCT-SEL": "Octopus Priority Select",
  "OCT-LGT": "Octopus Light Parcel",
  "OCT-PKT": "Octopus Tracked Packet",
  "OCT-PEX": "Octopus Postal Express",
  "OCT-PEM": "Octopus Postal Economy",
};

type Option = { serviceCode?: unknown; priceMinor?: unknown; currency?: unknown; source?: unknown; daysMin?: unknown; daysMax?: unknown; dutyTerms?: unknown };

export async function quoteBatch(raw: string,timeoutMs=40000) {
  const [user,supabase]=await Promise.all([getUser(),createClient()]);
  if (!user) return Response.json({}, { status: 401 });

  if (raw.length > 24_000) return Response.json({}, { status: 400 });
  let body: { items?: unknown } | null = null;
  try { body = JSON.parse(raw); } catch { return Response.json({}, { status: 400 }); }
  if (!body || !Array.isArray(body.items) || body.items.length === 0 || body.items.length > MAX_ITEMS) {
    return Response.json({}, { status: 400 });
  }
  // Each item is validated exactly like a single trial parcel.
  const parcels: { id: string; parcel: ReturnType<typeof parseTrial> }[] = [];
  for (const it of body.items as { id?: unknown; parcel?: unknown }[]) {
    if (!it || typeof it.id !== "string" || !/^[\w-]{1,64}$/.test(it.id) || !it.parcel) return Response.json({}, { status: 400 });
    const parcel = parseTrial(JSON.stringify(it.parcel));
    if (!parcel) return Response.json({}, { status: 400 });
    parcels.push({ id: it.id, parcel });
  }

  try {
    const db = supabase as unknown as { rpc: (name: "issue_shipping_trial") => Promise<{ data: string | null; error: unknown }> };
    const { data: ticket, error } = await db.rpc("issue_shipping_trial");
    if (error || !ticket) throw Error();
    if (ticket === "verification") return Response.json({}, { status: 403 });
    if (ticket === "limited") return Response.json({}, { status: 429 });

    const r = await fetch(appUrl("hq", "/api/v1/shipping-trial/batch"), {
      method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ ticket, parcels }),
    });
    if (!r.ok) return Response.json({}, { status: r.status === 400 ? 400 : 503 });
    const { results } = (await r.json()) as { results?: { id?: unknown; status?: unknown; options?: unknown }[] };
    if (!Array.isArray(results)) throw Error();

    const out = results.map((res) => {
      const options = (Array.isArray(res.options) ? (res.options as Option[]) : [])
        .filter((o) => o?.source === "live" && o.currency === "USD" && typeof o.serviceCode === "string" &&
          Number.isSafeInteger(o.priceMinor) && (o.priceMinor as number) > 0)
        .sort((a, b) => (a.priceMinor as number) - (b.priceMinor as number));
      const shape = (o: Option) => ({
        serviceCode: o.serviceCode as string,
        serviceName: titles[o.serviceCode as string] ?? "Octopus Logistics",
        priceMinor: o.priceMinor as number,
        daysMin: Number.isSafeInteger(o.daysMin) ? (o.daysMin as number) : null,
        daysMax: Number.isSafeInteger(o.daysMax) ? (o.daysMax as number) : null,
        dutyTerms: o.dutyTerms === "DDP" || o.dutyTerms === "DAP" ? o.dutyTerms : null,
      });
      const best = options[0];
      return {
        id: String(res.id ?? ""),
        status: typeof res.status === "number" ? res.status : 503,
        services: options.length,
        cheapest: best ? shape(best) : null,
        // Every live service, cheapest first, for pages that let the merchant choose one.
        options: options.map(shape),
      };
    });
    return Response.json({ results: out }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({}, { status: 503 });
  }
}
