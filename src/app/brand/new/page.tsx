import { Shell } from "@/components/shell/Shell";
import { ButtonLink, LoadFailed, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, Card, PageHead, TwoCol } from "@/components/detail";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { BrandForm } from "./client";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;


export default async function BrandNewPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const productParam = firstParam(sp.product) ?? "";
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "Make My Brand", href: "/brand" }, { label: "Start a brand job" }];
  const gate = gateState(user, orgIds, "the brand job form", "Brand jobs");
  if (gate)
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="Start a Make My Brand job" />
        {gate}
      </Shell>
    );

  let product: { id: string; title: string } | null = null;
  if (UUID.test(productParam)) {
    const { data } = await supabase.from("products").select("id, title").eq("id", productParam).maybeSingle()
      .returns<{ id: string; title: string } | null>();
    product = data ?? null;
  }
  const { data: orgId } = await rpc(supabase, "my_org_id");

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead title="Start a Make My Brand job" actions={<ButtonLink href="/brand">Back</ButtonLink>} />
      <TwoCol
        aside={
          <>
            <Card title="What branding costs">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Quoted with the run, not charged now. A brand quote appears under Quotes alongside the product quote. The
                print plate is yours to reuse on a repeat run.
              </p>
            </Card>
            <Card title="No artwork yet?">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Choose &ldquo;Design it for me&rdquo; and send what you have, even a photo of a label. Our studio redraws it
                and sends it back with the proof.
              </p>
            </Card>
          </>
        }
      >
        <Card>
          {orgId ? <BrandForm orgId={orgId} product={product} /> : <LoadFailed what="Your company account" />}
        </Card>
      </TwoCol>
    </Shell>
  );
}
