"use client";
import Link from "next/link";
import {useActionState} from "react";
import {addImport} from "./import-action";
export default function ImportProduct({id}:{id:string}){
 const [state,submit,busy]=useActionState(addImport,"");
 return <form action={submit} data-kyc="import" className="mt-3 rounded-xl border border-line bg-slate-50 p-3 text-sm">
   <input type="hidden" name="product" value={id}/>
   <div className="flex flex-wrap items-center justify-between gap-2">
     <div><strong>Sell in your store</strong><p className="text-xs text-slate-600">Save to My Products, then review eligibility and pricing for Shopify or your MCP website.</p></div>
     {state==="added"?<Link className="inline-flex min-h-11 items-center font-semibold underline" href="/dropship/pushed?tab=import">Review My Products →</Link>:
       <button className="min-h-11 rounded-lg bg-navy px-4 font-semibold text-white disabled:opacity-60" disabled={busy}>{busy?"Adding…":"Add to My Products"}</button>}
   </div>
   <p role="status">{state==="added"?"Saved. Review variants in Shopify or set your website prices in MCP AI Store Builder. Nothing published.":state==="check"?<>Product already saved or unavailable. <Link className="underline" href="/dropship/pushed?tab=import">Check list</Link></>:state==="access"?<>Could not add this item. Check your account, verification and <Link className="underline" href="/integrations">store access</Link>.</>:null}</p>
 </form>;
}
