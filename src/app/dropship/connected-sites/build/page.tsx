import {ownedLinks} from "@/lib/juniper";
import {Shell} from "@/components/shell/Shell";
import {getViewer} from "@/lib/viewer";
import {redirect} from "next/navigation";
import Builder from "./Builder";
import {loadOffers,buildCatalogue} from "./actions";

export const dynamic="force-dynamic";
export default async function BuildSite(){
  const {supabase,user,orgIds}=await getViewer();
  if(!user) redirect("/sign-in?next=%2Fdropship%2Fconnected-sites%2Fbuild");
  const db=supabase as unknown as {rpc:(n:string,a:object)=>Promise<{data:unknown;error:unknown}>};
  const admin=await db.rpc("is_admin",{});
  const manage=admin.data===true?<a href="/dropship/connected-sites/build/themes">Manage Theme Bank</a>:null;
  const access=orgIds.length===1?await db.rpc("ds_site_manage",{op:"list"}):null;
  if(!access||access.error||!Array.isArray(access.data))return <Shell>
    <h1>MCP AI Store Builder</h1>{manage}
    <p>Sign in as the owner of one verified dropshipping company to build an independent store.</p>
    <a href="/dropship/connected-sites">Connected sites</a>
  </Shell>;
  return <Shell>{manage}<Builder links={ownedLinks(access.data).map(({id,name,country})=>({id,name,country}))} loadAction={loadOffers} createAction={buildCatalogue}/></Shell>;
}
