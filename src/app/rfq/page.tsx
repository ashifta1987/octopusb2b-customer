import { MembershipNotice, blockedByMembership } from "@/components/WebsiteMembership";
import { websiteBrief } from "./brief";
import { randomUUID } from "node:crypto";
import { Shell } from "@/components/shell/Shell";
import { firstParam } from "@/components/catalogue/parts";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { PRODUCT_SPEC_COLUMNS, type PriceTier, type ProductDetail, type ProductSpec } from "@/lib/types";
import { draftScope,readFields } from "./drafts";
import { RfqForm } from "./client";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };
type ProductColumn = "id" | "slug" | "title" | "image_url" | "description" | "moq" | "unit" | "incoterm" | "hs_code" | "origin_country"
  | "lead_time_days" | "product_size_mm" | "carton_size_mm" | "qty_per_carton" | "gross_weight" | "net_weight" | "min_price_usd_cents" | "ready_to_ship";
const PRODUCT_COLUMNS = "id, slug, title, image_url, description, moq, unit, incoterm, hs_code, origin_country, lead_time_days, product_size_mm, carton_size_mm, qty_per_carton, gross_weight, net_weight, min_price_usd_cents, ready_to_ship";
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

  if (await blockedByMembership("rfq")) return <Shell><MembershipNotice feature="rfq"/></Shell>;
  let product: Parameters<typeof RfqForm>[0]["product"] = null;
  if (UUID.test(productParam)) {
    const [p, t, s] = await Promise.all([
      supabase
        .from("products")
        .select(PRODUCT_COLUMNS)
        .eq("id", productParam)
        .maybeSingle()
        .returns<Pick<ProductDetail, ProductColumn> | null>(),
      supabase
        .from("price_tiers")
        .select("min_qty, unit_price_usd_cents")
        .eq("product_id", productParam)
        .order("min_qty", { ascending: true })
        .returns<Pick<PriceTier, "min_qty" | "unit_price_usd_cents">[]>(),
      supabase
        .from("product_specs")
        .select(PRODUCT_SPEC_COLUMNS)
        .eq("product_id", productParam)
        .order("sort", { ascending: true })
        .limit(12)
        .returns<ProductSpec[]>(),
    ]);
    if (p.error) console.error("[rfq] product lookup failed:", p.error.message);
    if (p.data) {
      product = {
        ...p.data,
        unit: p.data.unit || "pcs",
        specs: (s.data ?? []).map((x) => ({ name: x.name, value: x.value })),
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
    .select("destination_country, destination_city")
    .order("created_at", { ascending: false })
    .limit(50)
    .returns<{ destination_country: string | null; destination_city: string | null }[]>();
  const countries = [...new Set((past.data ?? []).map((r) => r.destination_country).filter((c): c is string => Boolean(c)))];
  const ports = [...new Set((past.data ?? []).map((r) => r.destination_city).filter((c): c is string => Boolean(c)))].slice(0, 12);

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
        ports={ports}
        idem={randomUUID()}
      />
    </Shell>
  );
}
