import { Shell, preloadShell } from "@/components/shell/Shell";
import { ButtonLink, LoadFailed, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, PageHead } from "@/components/detail";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import {countries,methods,packs,routes,surfaces} from "../options";
import type {Database} from "@/lib/database.types";
import { BrandForm,type RepeatBrief } from "./client";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;


export default async function BrandNewPage({ searchParams }: { searchParams: Promise<Search> }) {
  preloadShell();
  const sp = await searchParams;
  let productParam = firstParam(sp.product) ?? "";
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "Brand projects", href: "/brand" }, { label: "New project" }];
  const gate = gateState(user, orgIds, "the brand request form", "Brand projects");
  if (gate)
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="New brand project" />
        {gate}
      </Shell>
    );

  const { data: orgId } = await rpc(supabase, "my_org_id");
  const source=firstParam(sp.repeat);
  let brief:RepeatBrief|undefined;
  if(source){
    type Row=Database["public"]["Tables"]["brand_projects"]["Row"];
    const {data:j,error}=await supabase.from("brand_projects")
     .select("ref,product_id,product_link,brand_name,artwork_route,logo_paths,brand_carriers,method,packaging,markets,quantity,stock_destination,bulk_country,colours,note")
     .eq("org_id",orgId??"").eq("ref",source).maybeSingle().returns<Pick<Row,"ref"|"product_id"|"product_link"|"brand_name"|"artwork_route"|"logo_paths"|"brand_carriers"|"method"|"packaging"|"markets"|"quantity"|"stock_destination"|"bulk_country"|"colours"|"note">|null>();
    if(!orgId||!j||error)return <Shell><PageHead title="Repeat order"/><p className="mb-4">This project is unavailable for your current company.</p><ButtonLink href="/brand">All projects</ButtonLink></Shell>;
    productParam=j.product_id??"";
    brief={
     source:j.ref,brand:j.brand_name??"",link:j.product_link??"",quantity:j.quantity?String(j.quantity):"",
     method:j.method&&Object.hasOwn(methods,j.method)?j.method:"unsure",packaging:j.packaging&&Object.hasOwn(packs,j.packaging)?j.packaging:"unsure",
     route:j.artwork_route&&Object.hasOwn(routes,j.artwork_route)?j.artwork_route as RepeatBrief["route"]:"",
     files:(j.logo_paths??[]).filter(x=>x.startsWith(orgId+"/")&&!x.includes("..")&&x.split("/").length===2).map(path=>({path,name:path.split("/")[1]})),
     markets:(j.markets??[]).filter(x=>countries.includes(x)),carriers:(j.brand_carriers??[]).filter(x=>surfaces.includes(x)),
     destination:j.stock_destination??"",country:countries.includes(j.bulk_country??"")?j.bulk_country??"":"",
     colours:j.colours??"",notes:(j.note??"").replace(/^Target unit price \(USD\) [\d.]+(?:\r?\n|$)/,"")
    };
  }
  let product: { id: string; title: string; image_url:string|null; description:string|null } | null = null;
  if (UUID.test(productParam)) {
    const { data } = await supabase.from("products").select("id, title, image_url, description").eq("id", productParam).maybeSingle()
      .returns<{ id: string; title: string; image_url:string|null; description:string|null } | null>();
    product = data ?? null;
  }


  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead title={brief?"Repeat order":"New brand project"} actions={<ButtonLink href={brief?"/brand?project="+encodeURIComponent(brief.source):"/brand"}>Back</ButtonLink>} />
      {orgId && user ? <BrandForm key={[orgId,user.id,source,productParam,firstParam(sp.draft)].join("|")} brief={brief} orgId={orgId} userId={user.id} product={product} resume={firstParam(sp.draft)==="1"}/> : <LoadFailed what="Your account"/>}
    </Shell>
  );
}
