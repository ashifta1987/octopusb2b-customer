import {Shell} from "@/components/shell/Shell";
import {getViewer} from "@/lib/viewer";
import {SignInState} from "@/components/states";
import Builder from "./Builder";
import {loadOffers,buildCatalogue} from "./actions";

export const dynamic="force-dynamic";
export default async function BuildSite(){
  const {supabase,user,orgIds}=await getViewer();
  if(!user)return <Shell><SignInState what="your independent websites"/></Shell>;
  const db=supabase as unknown as {rpc:(n:string,a:object)=>Promise<{data:unknown;error:unknown}>};
  const access=orgIds.length===1?await db.rpc("ds_site_manage",{op:"list"}):null;
  if(!access||access.error||!Array.isArray(access.data))return <Shell>
    <h1>MCP AI Store Builder</h1>
    <p>Sign in as the owner of one verified dropshipping company to build an independent store.</p>
    <a href="/dropship/connected-sites">Connected sites</a>
  </Shell>;
  return <Shell><Builder loadAction={loadOffers} createAction={buildCatalogue}/></Shell>;
}
