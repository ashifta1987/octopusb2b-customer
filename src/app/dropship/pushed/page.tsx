import Pricing from "./Pricing";
import {Shell} from "@/components/shell/Shell";
import {getViewer} from "@/lib/viewer";
import {rpc} from "@/lib/rpc";
import {isObj} from "@/lib/untyped";
import type {Json} from "@/lib/database.types";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import Link from "next/link";
import {randomUUID} from "node:crypto";

const path="/dropship/pushed";
const rows=(v:Json|undefined)=>Array.isArray(v)?v.filter(isObj):[];
const str=(v:Json|undefined)=>typeof v==="string"?v:"";
async function retry(id:string,key:string,form:FormData){
  "use server";
  const {user,supabase}=await getViewer();
  if(!user) redirect("/sign-in?next="+path);
  const {data,error}=await rpc(supabase,"ds_pushed_list");
  if(error || !isObj(data) || data.store_needs_reconnect || !isObj(data.store) || form.get("confirm")!=="yes" ||
     !rows(data.failed).some(j=>j.id===id && j.kind==="push" && j.status==="failed")) redirect(path+"?result=review");
  const res=await rpc(supabase,"ds_push_retry",{p_job_ids:[id],p_request_key:key,p_confirm_below_min:[]});
  revalidatePath("/dropship");
  redirect(path+(res.error?"?result=review":"?result=submitted"));
}

export default async function Listings({searchParams}:{searchParams:Promise<{tab?:string;result?:string}>}){
  const {user,supabase}=await getViewer();
  if(!user) redirect("/sign-in?next="+path);
  const {tab="issues",result}=await searchParams;
  const imports=tab==="import";
  const {data,error}=tab==="pricing"?await rpc(supabase,"ds_pricing_get"):imports?await rpc(supabase,"ds_import_list"):await rpc(supabase,"ds_pushed_list");
  const info=isObj(data)?data:{};
  const all=rows(tab==="issues"?info.failed:info.rows);
  const list=tab==="issues"?all.filter((job,i)=>!job.product_id||all.findIndex(j=>j.product_id===job.product_id)===i):all;
  const rules=isObj(info.rules)?info.rules:null;
  const store=isObj(info.store)?str(info.store.shop_domain):"";
  return <Shell>
    <Link className="text-sm text-primary" href="/dropship">← My dropship store</Link>
    <h1 className="my-3 text-xl font-bold text-heading">Store listings</h1>
    {store && <p className="mb-3 break-all text-sm">{store}</p>}
    <nav aria-label="Store listings" className="mb-4 flex flex-wrap gap-2">
      {[["issues","Failed pushes"],["linked","Linked products"],["import","Import list"],["pricing","Pricing rules"]].map(([id,name])=><Link key={id} href={path+"?tab="+id} aria-current={id===tab?"page":undefined} className={"rounded-md border border-blue-300 px-4 py-2 text-sm font-semibold "+(id===tab?"bg-blue-900 text-white":"bg-white text-blue-900")}>{name}</Link>)}
      <Link href="/integrations" className="p-2 text-primary">Sales channels</Link>
    </nav>
    {result && <p role="status" className="mb-3 rounded border bg-white p-3">{result==="submitted"?"Retry request submitted. Check the linked product before assuming it is published.":"Retry unavailable. Review the product, connection and pricing rules."}</p>}
    {info.store_needs_reconnect===true && <Link className="text-primary" href="/integrations">Review store connection →</Link>}
    {error || !isObj(data) ? <p role="alert">Could not load listings. Check your store access or <Link href="/support/new?topic=channel" className="text-primary">contact Support</Link>.</p> :
    tab==="pricing" ? (rules?<Pricing data={info} rules={rules} key={str(rules.saved_at)}/>:<p>Pricing settings unavailable.</p>) : !list.length?<p className="rounded border bg-white p-4">{tab==="issues"?"No unresolved failed pushes.":"No products in this list."}</p>:
    <div className="space-y-3">{tab==="issues" && <p className="text-sm text-slate-700">{list.length} affected {list.length===1?"product":"products"} · {all.length} unresolved attempts</p>}{list.map((j,i)=><article key={str(j.id)||i} className="rounded-md border border-blue-200 bg-white p-4">
      <h2 className="font-semibold text-heading">{str(j.title)||str(j.model_no)||"Product"}</h2>
      <p className="my-1 text-sm">{str(j.model_no)} · {str(j.status)||str(j.store_status)||(j.ready===true?"Ready":"Review needed")} {str(j.sync_state)}</p>
      <p className="break-words text-sm text-red-800">{str(j.error_code)} {str(j.error_message)||str(j.sync_message)}</p>
      {Array.isArray(j.problems) && <p className="text-sm">{j.problems.map(p=>isObj(p)?str(p.message)||str(p.code):str(p)).filter(Boolean).join(" · ")}</p>}
      {j.error_code==="METAFIELD_MISMATCH" && <p className="my-2 rounded bg-amber-50 p-3 text-sm text-amber-950">Shopify rejected a custom field on this attempt. The connector has since been updated. Review the product before retrying.</p>}
      <div className="mt-3 flex flex-wrap gap-4 text-sm font-semibold text-primary">
        {str(j.product_id) && <Link href={"/dropship-catalogue/"+encodeURIComponent(str(j.product_id))}>Review product</Link>}
        {tab==="issues" && <Link href={"/support/new?push="+encodeURIComponent(str(j.id))}>Get help</Link>}
      </div>
      {tab==="issues" && <details className="mt-2 text-sm"><summary className="cursor-pointer">Attempt history</summary>{all.filter(a=>a.product_id===j.product_id).map(a=><p key={str(a.id)} className="border-b py-2">{new Date(str(a.created_at)).toUTCString()} · {str(a.error_code)||str(a.status)}</p>)}</details>}
      {tab==="issues" && store && !info.store_needs_reconnect && j.kind==="push" && j.status==="failed" && <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-primary">Review retry</summary>
        <form action={retry.bind(null,str(j.id),randomUUID())} className="mt-2 space-y-3">
          <label className="block"><input type="checkbox" name="confirm" value="yes" required/> Retry this product on {store} with current listing settings. This may publish or update the live listing.</label>
          <button className="rounded bg-blue-800 px-3 py-2 text-white">Retry this product</button>
        </form>
      </details>}
    </article>)}</div>}
  </Shell>;
}