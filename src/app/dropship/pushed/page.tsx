import {Photo} from "@/components/catalogue/Photo";
import {builderRows,savedStore} from "@/lib/builder-catalogue";
import {snapshot,retryPush,retryTarget} from "@/lib/channel-snapshot";
import {adminLink} from "@/lib/shopify-links";
import {readDsChannels} from "@/lib/untyped";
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
async function retry(target:NonNullable<ReturnType<typeof retryTarget>>,key:string,form:FormData){
  "use server";
  const {user,supabase}=await getViewer();
  if(!user) redirect("/sign-in?next="+path);
  const res=await retryPush(supabase,target,key,form);
  if(!res)redirect(path+"?result=review");
  revalidatePath("/dropship");revalidatePath("/integrations");revalidatePath(path);
  const queued=!res.error&&isObj(res.data)&&Number(res.data.queued)>0;
  redirect(path+(queued?"?result=submitted":"?result=review"));
}

function RetryReview({issue}:{issue:Json}) {
  const target = retryTarget(issue);
  if (!target) return <p className="mt-3 text-sm">Review this listing in Shopify before trying again. We could not verify the original status or store.</p>;
  const active = target.status === "ACTIVE";
  const label = active ? "Active" : "Draft";
  return <details className="mt-3 text-sm">
    <summary className="cursor-pointer font-semibold text-primary">Review retry as {label}</summary>
    <form data-kyc="retry" action={retry.bind(null,target,randomUUID())} className="mt-2 space-y-3">
      <p>This retry keeps the original <strong>{label}</strong> status even if your default has changed.
        {" "}{active ? "Customers may see the product on connected sales channels." : "The product will be unpublished, even if it is currently active."}</p>
      <p>To choose another status, review the product in Octopus Dropship on Shopify.</p>
      <label className="block break-words"><input type="checkbox" name="confirm" value={target.status} required/> Retry this product as {label} on {target.shop}.</label>
      <button type="submit" className="rounded bg-blue-800 px-3 py-2 text-white">Retry as {label}</button>
    </form>
  </details>;
}

export default async function Listings({searchParams}:{searchParams:Promise<{tab?:string;result?:string;q?:string}>}){
  const {user,supabase}=await getViewer();
  const {tab: requested, result, q}=await searchParams;
  const tab = requested === "import" || requested === "linked" || requested === "pricing" ? requested : "issues";
  if (!user) redirect("/sign-in?next=" + encodeURIComponent(path + "?tab=" + tab));
  const imports=tab==="import";
  const [listing,channels,builder]=await Promise.all([tab==="issues"?snapshot(supabase):tab==="pricing"?rpc(supabase,"ds_pricing_get"):imports?rpc(supabase,"ds_import_list"):rpc(supabase,"ds_pushed_list"),
    imports?rpc(supabase,"ds_channels_page"):null, imports?savedStore(supabase).catch(()=>null):null]);
  const {data,error}=listing;
  const shops=channels&&!channels.error?readDsChannels(channels.data).connections.filter(c=>adminLink(c)):[];
  const shopUrl=shops.length===1?adminLink(shops[0]):null;
  const info=isObj(data)?data:{};
  const all=rows(tab==="issues"?info.issues:info.rows);
  const term=typeof q==="string"?q.trim().slice(0,100):"";
  const list=term && (imports||tab==="linked") ? all.filter(j=>[j.title,j.model_no,j.shop].some(v=>str(v).toLowerCase().includes(term.toLowerCase()))) : all;
  const selected=new Set(list.map(j=>str(j.product_id)).filter(Boolean));
  const checked=imports&&builder?.saved&&!error&&selected.size
    ? await builderRows(supabase,builder.saved,selected).catch(()=>null) : null;
  const byProduct=new Map(checked?.map(item=>[item.row.product_id,item] as const));
  const rules=isObj(info.rules)?info.rules:null;
  const store=isObj(info.store)?str(info.store.shop_domain):"";
  function productHeader(id:string) {
    const item=byProduct.get(id);
    const image=item?.offer?.image;
    const verified=image && item?.row.images?.includes(image);
    return <>
      <div className="cc-drop-photo">
        {verified?<Photo src={image} alt="" sizes="(max-width: 640px) 95vw, 384px" />:"Photo unavailable"}
      </div>
      <span className="cc-category">{item?.row.category || "Dropshipping"}</span>
    </>;
  }
  function builderInfo(id:string) {
    const item=byProduct.get(id);
    const stock=item?.stock;
    const label=item?.status.label ?? (checked?"Unavailable in the current catalogue":"Status unavailable");
    return <div className="cc-saved-facts">
      {item?.offer&&<div className="cc-goods">Goods cost <strong>US$ {(item.offer.goods/100).toFixed(2)}</strong></div>}
      <span className={item?.status.eligible?"rounded-md bg-emerald-50 px-3 py-2 text-emerald-900":"rounded-md bg-amber-50 px-3 py-2 text-amber-950"}>
        <strong>MCP AI Store Builder</strong> · {label}
      </span>
      {stock?.own_units!=null&&<span>{stock.own_units} available in warehouse</span>}
      {stock&&<span>{stock.qc_passed===null?"QC pending verification":stock.qc_passed?"QC passed":"QC failed"}</span>}
    </div>;
  }
  return <Shell>
    <Link className="text-sm text-primary" href="/dropshipping">← Dropshipping</Link>
    <h1 className="my-3 text-xl font-bold text-heading">{imports?"My Products":tab==="pricing"?"Shopify pricing":tab==="linked"?"Linked products":"Listing issues"}</h1>
    {info.limited === true && <p role="status" className="mb-3 rounded-md bg-blue-50 p-3 text-sm">Read-only review. Retry and per-store diagnostics are unavailable here.</p>}
    {store && <p className="mb-3 break-all text-sm">{store}</p>}
    <nav aria-label="Store listings" className="mb-4 flex flex-wrap gap-2">
      {[["import","My Products"],["pricing","Pricing rules"],["linked","Linked products"],["issues","Listing issues"]].map(([id,name])=><Link key={id} href={path+"?tab="+id} aria-current={id===tab?"page":undefined} className={"inline-flex min-h-11 items-center rounded-md border border-blue-300 px-3 py-2 text-sm font-semibold "+(id===tab?"bg-blue-900 text-white":"bg-white text-blue-900")}>{name}</Link>)}
      <Link href="/integrations" className="p-2 text-primary">Dropship via Shopify</Link>
    </nav>
    {imports&&<section className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-white p-4 text-sm">
      <div className="min-w-0 grow basis-56"><h2 className="font-bold">Choose where to sell</h2>
        {process.env.VERCEL_ENV==="production" && <a className="underline" href="/api/store-mcp/authorize">Manage ChatGPT access</a>}
        <p>For Shopify, review pricing and send a draft in the Shopify app. For MCP, select a market and set margins in the builder. Saving here does not publish products.</p></div>
      <Link href="/dropship/connected-sites/build" className="rounded-lg bg-blue-900 px-4 py-3 font-semibold text-white">MCP AI Store Builder</Link>
      {(process.env.VERCEL_ENV === "preview" || process.env.VERCEL_ENV === "production") && <Link href="/dropship/connected-sites" className="underline">Saved websites</Link>}
      <Link href="/dropshipping?view=products" className="underline">Find products</Link>
      {shopUrl&&(!store||store===shops[0].shop)?<a href={shopUrl} rel="noopener noreferrer" target="_blank" className="rounded-lg bg-navy px-4 py-3 text-white">Review draft in Shopify ↗</a>:<Link href="/integrations" className="underline">Check store connection</Link>}
    </section>}
    {tab==="linked"&&<p className="mb-3 text-sm">Check the status and sync result below. Confirm sales channel visibility in Shopify before sharing a product.</p>}
    {(imports||tab==="linked")&&!error&&isObj(data)&&<form method="get" action={path} className="mb-4 flex flex-wrap items-center gap-2">
      <input type="hidden" name="tab" value={tab}/>
      <input key={term} name="q" type="search" maxLength={100} defaultValue={term} aria-label="Search saved products" placeholder="Product name or model" className="min-h-11 min-w-0 flex-1 basis-48 rounded-lg border border-slate-300 bg-white px-3 text-base"/>
      <button className="min-h-11 rounded-lg bg-navy px-4 text-sm font-semibold text-white">Search</button>
      {term&&<Link className="inline-flex min-h-11 items-center underline" href={path+"?tab="+tab}>Clear</Link>}
      <span className="text-sm" role="status">{list.length} of {all.length} shown</span>
    </form>}
    {result && <p role="status" className="mb-3 rounded border bg-white p-3">{result==="submitted"?"Retry request submitted. Check the linked product before assuming it is published.":"Retry unavailable. Review the product, connection and pricing rules."}</p>}
    {info.store_needs_reconnect===true && <Link className="text-primary" href="/integrations">Review store connection →</Link>}
    {error || !isObj(data) ? <p role="alert">Could not load listings. Check your store access or <Link href="/support/new?topic=channel" className="text-primary">contact Support</Link>.</p> :
    tab==="pricing" ? (rules?<Pricing data={info} rules={rules}/>:<p>Pricing settings unavailable.</p>) : !list.length?<p className="rounded border bg-white p-4">{term?"No matches. Clear the search to see all items.":tab==="issues"?"No unresolved listing issues.":imports?<Link className="underline" href="/dropshipping?view=products">Find products to save →</Link>:"No linked products yet. Review your drafts in Shopify."}</p>:
    <div className={imports?"cc-drop-grid":"space-y-3"}>{tab==="issues" && <p className="text-sm text-slate-700">{list.length} listing {list.length===1?"issue":"issues"} across stores</p>}{list.map((j,i)=><article key={str(j.id)||i} className={imports?"cc-drop cc-saved":"rounded-md border border-blue-200 bg-white p-4"}>
      {imports&&productHeader(str(j.product_id))}
      <h2 className="font-semibold text-heading">{str(j.title)||str(j.model_no)||"Product"}</h2>{str(j.shop)&&<p className="break-all text-sm">{str(j.shop)}</p>}
      <p className="my-1 text-sm">{str(j.model_no)} · {imports?"Shopify listing · ":""}{(str(j.status)||str(j.store_status)||(j.ready===true?"Ready":"Review needed")).replaceAll("_"," ")}{str(j.sync_state)&&" · "+str(j.sync_state).replaceAll("_"," ")}</p>
      {imports&&builderInfo(str(j.product_id))}
      {imports&&<p className="my-2 text-sm">{Number(j.variants_included??0)} of {Number(j.variants_total??0)} variants selected · {j.linked===true?"Already linked":j.ready===true?"Ready for review":"Check the listing before publishing"}</p>}
      <p className="break-words text-sm text-red-800">{str(j.error_code)} {str(j.error_message)||str(j.sync_message)}</p>
      {Array.isArray(j.problems) && <p className="text-sm">{j.problems.map(p=>isObj(p)?str(p.message)||str(p.code):str(p)).filter(Boolean).join(" · ")}</p>}
      {j.error_code==="METAFIELD_MISMATCH" && <p className="my-2 rounded bg-amber-50 p-3 text-sm text-amber-950">Shopify rejected the listing identifier on the last attempt. Check the product and the retry status below.</p>}
      <div className={imports?"cc-saved-action":"mt-3 flex flex-wrap gap-4 text-sm font-semibold text-primary"}>
        {str(j.product_id) && <Link href={"/dropshipping/"+encodeURIComponent(str(j.product_id))}>Review product</Link>}
        {tab==="issues" && <Link href={"/support/new?push="+encodeURIComponent(str(j.id))}>Get help</Link>}
      </div>
      {tab==="issues" && j.retryable===true && <RetryReview issue={j}/>}
    </article>)}</div>}
  </Shell>;
}
