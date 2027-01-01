"use server";

import { publication,selectionDiff } from "@/lib/store-selection";
import {themes,defaults,readDesign,type Design} from "@/lib/store-design";
import { getViewer } from "@/lib/viewer";
import { appUrl } from "@/lib/hosts";
import { validateConcept, draftKey, generatedLook, visualBrief, type Visuals, type StoreConcept } from "@/lib/store-agent";
import { readDraft, storeError, type Draft, type Theme } from "@/lib/store-builder";
import { inspectInventory } from "./inventory-actions";
import { verified, unchanged, type InventoryReport } from "@/lib/store-readiness";
import { candidate } from "@/lib/store-review";
import { validHandle } from "@/lib/hosted-store";

type Obj = Record<string, unknown>;
type Result = { ok: true; handle: string | null } | { ok: false; message: string };
type Db = { rpc(name: string, args?: object): PromiseLike<{ data: Obj | null; error: {message: string} | null }> };
const safeError = (message: string, fallback: string) => /^(?:KYC_REQUIRED|INVALID_INPUT): (.{1,200})$/.exec(message)?.[1] ?? storeError(message,fallback);

export async function generateStoreConcept(input: {name:string;focus:string;country:string;theme:Theme;brief?:string}): Promise<{ok:true;concept:StoreConcept;visuals?:Visuals}|{ok:false;message:string}> {
  const {supabase,user,orgIds} = await getViewer();
  if (!user || orgIds.length !== 1) return {ok:false,message:"Sign in with your merchant account first."};
  const {data} = await supabase.auth.getSession();
  if (!data.session?.access_token || data.session.user.id !== user.id) return {ok:false,message:"Sign in again."};
  try {
    const brief = input.brief === undefined ? undefined : visualBrief(input.brief);
    const response = await fetch(appUrl("hq","/api/v1/store-agent/concept"),{
      method:"POST",headers:{Authorization:"Bearer "+data.session.access_token,"Content-Type":"application/json"},
      body:JSON.stringify({name:input.name,focus:input.focus,country:input.country,theme:input.theme,brief}),
      redirect:"error",cache:"no-store",signal:AbortSignal.timeout(38000),
    });
    if (response.status === 429) return {ok:false,message:"GPT has reached its limit. Try the guided option or return later."};
    if (response.status === 401) return {ok:false,message:"Sign in again before generating a store."};
    if (response.status === 403) return {ok:false,message:"Check company verification, dropshipping access and editing permissions."};
    if (!response.ok) throw Error();
    const body = await response.json();
    if (body.source !== "openai") throw Error();
    const { name, headline, theme, ...visuals } = body.concept;
    const concept = validateConcept(brief ? { name, headline, theme } : body.concept);
    if (brief) generatedLook(visuals);
    if (input.name.trim() && concept.name !== input.name.trim()) throw Error();
    return brief ? {ok:true,concept,visuals} : {ok:true,concept};
  } catch {
    return {ok:false,message:"GPT is temporarily unavailable. Try the guided option."};
  }
}

/** Send only a design brief. The model has no control over inventory, prices or publication. */
export async function suggestDesign(name:string,country:string,brief:string):Promise<
 {ok:true;name:string;headline:string;design:Design}|{ok:false;message:string}>{
 const {supabase,user,orgIds}=await getViewer();
 if(!user||orgIds.length!==1)return {ok:false,message:"Sign in as a merchant to use AI."};
 const {data}=await supabase.auth.getSession();
 if(!data.session?.access_token||data.session.user.id!==user.id)return {ok:false,message:"Sign in again."};
 try{
  brief=visualBrief(brief);
  const response=await fetch(appUrl("hq","/api/v1/store-agent/concept"),{
    method:"POST",headers:{Authorization:"Bearer "+data.session.access_token,"Content-Type":"application/json"},
    body:JSON.stringify({name:name.trim(),focus:"",country,theme:"sea",brief:brief.trim()}),
    redirect:"error",cache:"no-store",signal:AbortSignal.timeout(38000)});
  const body=await response.json();
  if(!response.ok||body.source!=="openai")return {ok:false,message:typeof body.error==="string"?body.error.slice(0,160):"AI design unavailable. Choose a theme below."};
  const {name:n,headline,theme,preset,paper,accent,font,frame,columns}=body.concept;
  const text=validateConcept({name:n,headline,theme}),t=themes.find(t=>t.id===preset);
  const design=t&&readDesign({...defaults(t),paper,accent,font,frame,columns});
  if(!design||!brief.trim()||(name.trim()&&name.trim()!==text.name))throw Error();
  return {ok:true,name:text.name,headline:text.headline,design};
 }catch{return {ok:false,message:"AI design unavailable. Pick a theme or try again."}}
}

export async function hostedStoreStatus(): Promise<Result> {
  const {supabase,user,orgIds} = await getViewer();
  if (!user || orgIds.length !== 1) return {ok:false,message:"Sign in with your merchant account."};
  const db = supabase as unknown as Db;
  const {data,error} = await db.rpc("ds_hosted_store_status");
  if (error || !data) return {ok:false,message:"Hosted storefronts are not available right now."};
  return {ok:true,handle:validHandle(data.handle)?data.handle:null};
}

/** Exact saved revision must match the reviewed draft. Database rechecks merchant, KYC, stock and product text. */
export async function publishHostedStore(reviewed: Draft, report: InventoryReport, previous:string[], approvedRemovals:string[]): Promise<Result> {
  const {supabase,user,orgIds} = await getViewer();
  if (!user || orgIds.length !== 1) return {ok:false,message:"Sign in with your merchant account."};
  const db = supabase as unknown as Db;
  const saved = await db.rpc("ds_store_get");
  if (saved.error || saved.data?.can_edit !== true) return {ok:false,message:"Store editing permission is required."};
  const draft = readDraft(saved.data.draft);
  if (!reviewed || draftKey(draft) !== draftKey(readDraft(reviewed))) return {ok:false,message:"Your saved draft changed. Review it again."};
  if (!draft.productIds.length || draft.productIds.length > 20 || !draft.email || !draft.returns) return {ok:false,message:"Select 1 to 20 products and enter your contact and returns policy."};
  if (!report || !Array.isArray(report.lines) || report.revision !== saved.data.revision || !verified(report, draft))
    return {ok:false,message:"Review stock and prices again before publishing."};
  const snapshot=publication(saved.data.published);
  const removed=selectionDiff(snapshot,draft).removed.map(p=>p.id);
  if(JSON.stringify(snapshot.items.map(p=>p.id))!==JSON.stringify(previous) ||
     JSON.stringify(removed)!==JSON.stringify(approvedRemovals))
    return {ok:false,message:"The published selection or removal approval changed. Review the website again."};
  const latest = await inspectInventory(draft);
  if ("error" in latest || !verified(report,draft) || !verified(latest.report,draft) || !unchanged(report,latest.report))
    return {ok:false,message:"Stock, delivery or pricing changed, or the check expired. Review the latest figures before publishing."};
  // The same public projection must pass private review and the final server check.
  const eligible = new Set(latest.report.lines.map(line => line.id));
  if (!candidate(draft, saved.data.my_products, eligible))
    return {ok:false,message:"Check your store name, support email, returns policy and product details. Review the website again."};
  const r = await db.rpc("ds_builder_publish_checked",{p_revision:saved.data.revision,p_products:draft.productIds,p_previous:previous,p_removed:approvedRemovals});
  if (r.error || !validHandle(r.data?.handle)) return {ok:false,message:safeError(r.error?.message??"","Your store could not be published. Check the review.")};
  return {ok:true,handle:r.data!.handle as string};
}

export async function unpublishHostedStore(): Promise<Result> {
  const {supabase,user,orgIds} = await getViewer();
  if (!user || orgIds.length !== 1) return {ok:false,message:"Sign in with your merchant account."};
  const r = await (supabase as unknown as Db).rpc("ds_store_unpublish");
  return r.error ? {ok:false,message:safeError(r.error.message,"The storefront could not be unpublished.")} : {ok:true,handle:null};
}
