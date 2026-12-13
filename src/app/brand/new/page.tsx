import { Shell } from "@/components/shell/Shell";
import { ButtonLink, LoadFailed, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, PageHead } from "@/components/detail";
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
  const crumbs = [{ label: "Make My Brand", href: "/brand" }, { label: "New project" }];
  const gate = gateState(user, orgIds, "the brand job form", "Brand jobs");
  if (gate)
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="New brand project" />
        {gate}
      </Shell>
    );

  let product: { id: string; title: string; image_url:string|null } | null = null;
  if (UUID.test(productParam)) {
    const { data } = await supabase.from("products").select("id, title, image_url").eq("id", productParam).maybeSingle()
      .returns<{ id: string; title: string; image_url:string|null } | null>();
    product = data ?? null;
  }
  const { data: orgId } = await rpc(supabase, "my_org_id");

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead title="New brand project" actions={<ButtonLink href="/brand">Back</ButtonLink>} />
      {orgId && user ? <BrandForm orgId={orgId} userId={user.id} product={product} resume={firstParam(sp.draft)==="1"}/> : <LoadFailed what="Your account"/>}
    </Shell>
  );
}
