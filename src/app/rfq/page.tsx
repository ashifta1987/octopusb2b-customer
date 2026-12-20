import { websiteBrief } from "./brief";
import { randomUUID } from "node:crypto";
import { Shell } from "@/components/shell/Shell";
import { firstParam } from "@/components/catalogue/parts";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import type { PriceTier, ProductDetail } from "@/lib/types";
import { draftScope,readFields } from "./drafts";
import { RfqForm } from "./client";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function RfqPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const productParam = firstParam(sp.product) ?? "";
  const brief = websiteBrief(sp);
  const { supabase, user, orgIds } = await getViewer();

  if (!user || orgIds.length === 0) {
    return (
      <Shell>
        <h1 className="text-[19px] leading-7 font-bold text-heading">Request a quote</h1>
        {!user ? <SignInState what="the quote request form" /> : <NoCompanyState what="Quote requests" />}
      </Shell>
    );
  }

  let product: Parameters<typeof RfqForm>[0]["product"] = null;
  if (UUID.test(productParam)) {
    const [p, t] = await Promise.all([
      supabase
        .from("products")
        .select("id, title, image_url, description, moq, unit, incoterm")
        .eq("id", productParam)
        .maybeSingle()
        .returns<Pick<ProductDetail, "id" | "title" | "image_url" | "description" | "moq" | "unit" | "incoterm"> | null>(),
      supabase
        .from("price_tiers")
        .select("min_qty, unit_price_usd_cents")
        .eq("product_id", productParam)
        .order("min_qty", { ascending: true })
        .returns<Pick<PriceTier, "min_qty" | "unit_price_usd_cents">[]>(),
    ]);
    if (p.error) console.error("[rfq] product lookup failed:", p.error.message);
    if (p.data) {
      product = {
        ...p.data,
        unit: p.data.unit || "pcs",
        tiers: (t.data ?? [])
          .filter((x): x is { min_qty: number; unit_price_usd_cents: number } => x.unit_price_usd_cents != null)
          .map((x) => ({ min_qty: x.min_qty, cents: x.unit_price_usd_cents })),
      };
    }
  }

  const scope=await draftScope(product?.id);
  const draft=scope ? (await scope.table.select("fields,saved_at").match(scope.key).maybeSingle()).data : null;
  const past = await supabase
    .from("rfqs")
    .select("destination_country")
    
    .limit(50)
    .returns<{ destination_country: string | null }[]>();
  const countries = [...new Set((past.data ?? []).map((r) => r.destination_country).filter((c): c is string => Boolean(c)))];

  return (
    <Shell>
      {draft && Object.keys(brief).length > 0 && (
        <p className="mb-3 text-sm">You have a saved quote. Your existing draft takes priority over the website brief.</p>
      )}
      <RfqForm
        product={product}
        key={JSON.stringify([product?.id, brief])}
        draft={draft ? readFields(draft.fields) : brief} savedAt={draft?.saved_at ?? ""}
        initialQty={null}
        countries={countries}
        idem={randomUUID()}
      />
    </Shell>
  );
}
