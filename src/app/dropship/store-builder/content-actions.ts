"use server";
import {
  readUsage,
  isSlug,
  pageSuggestions,
  type Slug,
  type StorePage,
} from "@/lib/store-pages";
import {isSeason} from "@/lib/promotion-calendar";
import { getViewer } from "@/lib/viewer";
import { appUrl } from "@/lib/hosts";
import { plain, validId } from "@/lib/studio-content";
import { readDraft } from "@/lib/store-builder";

async function editor(body: BodyInit, type: string, kind?: string) {
  const { user, supabase, orgIds } = await getViewer();
  if (!user || orgIds.length !== 1) throw Error();
  const { data } = await supabase.auth.getSession();
  if (!data.session || data.session.user.id !== user.id) throw Error();
  const r = await fetch(appUrl("hq", "/api/v1/store-agent/editor"), {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    body,
    signal: AbortSignal.timeout(40000),
    headers: {
      Authorization: "Bearer " + data.session.access_token,
      "Content-Type": type,
      ...(kind ? { "X-Studio-Image": kind } : {}),
    },
  });
  const json = await r.json();
  return r.ok
    ? json
    : { error: plain(json.error, 180) ? json.error : "Service unavailable." };
}
export async function requestBrandConcept(brief:string){
 if(!plain(brief,150)||brief.trim().length<3)return {error:"Enter a short brand direction."};
 try{
 const r=await editor(JSON.stringify({brandKit:true,brief:brief.trim()}),"application/json");
 if(r.source!=="openai"||!r.kit)return {error: r.error||"Logo generation unavailable."};
 return {kit:r.kit as unknown};
 }catch{return {error:"Unable to generate a logo. Try a starter design."}}
}
export async function uploadBrand(
  data: FormData,
): Promise<{ asset: string } | { error: string }> {
  try {
    const file = data.get("file"),
      kind = data.get("kind");
    if (
      !(file instanceof File) ||
      file.size > 2097152 ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      (kind !== "logo" && kind !== "banner")
    )
      return { error: "Use a PNG, JPEG or WebP file up to 2 MB." };
    const result = await editor(file, file.type, kind);
    return validId(result.asset)
      ? { asset: result.asset }
      : { error: result.error || "Could not store image." };
  } catch {
    return { error: "Image upload failed. Please retry." };
  }
}
export async function suggestCopy(
  product: string,
  tone: string,
): Promise<{ description: string } | { error: string }> {
  try {
    if (
      !validId(product) ||
      !["Simple", "Editorial", "Playful", "Practical"].includes(tone)
    )
      throw Error();
    const r = await editor(
      JSON.stringify({ product, tone }),
      "application/json",
    );
    return r.source === "openai" && plain(r.description, 800)
      ? { description: r.description }
      : { error: r.error || "No description returned." };
  } catch {
    return { error: "Unable to generate text. Please retry." };
  }
}
export async function versions() {
  const { user, supabase, orgIds } = await getViewer();
  if (!user || orgIds.length !== 1) return null;
  const db = supabase as unknown as {
    rpc(name: string): PromiseLike<{ data: unknown; error: unknown }>;
  };
  const [saved, history] = await Promise.all([
    db.rpc("ds_store_get"),
    db.rpc("ds_studio_versions"),
  ]);
  const store = saved.data as {
    can_edit?: boolean;
    revision?: number;
    my_products?: { id: string }[];
    draft?: unknown;
  };
  if (
    saved.error ||
    history.error ||
    !Array.isArray(history.data) ||
    !store?.can_edit ||
    !Array.isArray(store.my_products)
  )
    return null;
  const selected = new Set(store.my_products.map((p) => p.id));
  const productIds = readDraft(store.draft).productIds.filter(id=>selected.has(id));
  return history.data.filter(v=>v.revision!==store.revision).map((v) => {
    const { name, headline, theme, design, studio } = readDraft({
      ...v.snapshot,
      productIds,
    });
    return {
      revision: Number(v.revision),
      at: String(v.at),
      name,
      headline,
      theme,
      design,
      studio,
    };
  });
}

export async function pageAllowance() {
  try {
    return readUsage(
      await editor(JSON.stringify({ usage: true }), "application/json"),
    );
  } catch {
    return null;
  }
}
export async function suggestPages(
  tone: string,
  page?: Slug,
): Promise<{ pages: StorePage[] } | { error: string }> {
  try {
    if (!["Simple", "Editorial", "Playful", "Practical"].includes(tone))
      throw Error();
    if (page !== undefined && !isSlug(page)) throw Error();
    const result = await editor(
      JSON.stringify({ pages: true, tone, page }),
      "application/json",
    );
    if (result.source !== "openai")
      return { error: result.error || "AI pages are unavailable." };
    const pages = pageSuggestions(result.pages, page);
    if (pages) return { pages };
  } catch {}
  return {
    error:
      "Could not prepare page suggestions. Try again or write the pages manually.",
  };
}

export async function interpretMessage(
  message: string,
  current: string,
): Promise<{ plan: unknown } | { error: string }> {
  try {
    if (
      !plain(message, 360) ||
      message.trim().length < 3 ||
      !plain(current, 200)
    )
      throw Error();
    const result = await editor(
      JSON.stringify({ message, current }),
      "application/json",
    );
    if (result.source === "openai" && result.plan) return { plan: result.plan };
    return {
      error:
        result.error || "AI could not prepare this proposal. Try guided mode.",
    };
  } catch {
    return { error: "The AI service is unavailable. Try guided mode." };
  }
}

export async function requestCampaign(product:string,slot:number,version:number,brief:string){
 if(!validId(product)||!Number.isSafeInteger(slot)||slot<1||slot>6||!Number.isSafeInteger(version)||version<1||!plain(brief,130)||brief.trim().length<3)return {error:"Check your product, brand kit and brief."};
 try{
 const r=await editor(JSON.stringify({campaign:true,product,slot,version,brief:brief.trim()}),"application/json");
 if(r.source!=="openai"||!r.campaign)return {error:r.error||"Campaign unavailable."};
 return {campaign:r.campaign as unknown};
 }catch{return {error:"AI unavailable. Preview your own headline instead."};}
}

export async function requestSeries(product:string,slot:number,version:number,season:string,days:number,brief:string){
 if(!validId(product)||!isSeason(season)||![7,14,28].includes(days)||!Number.isSafeInteger(slot)||slot<0||slot>6||!Number.isSafeInteger(version)||version<0||((slot===0)!==(version===0))||!plain(brief,130)||brief.trim().length<3)return {error:"Check your product, campaign and direction."};
 try{
 const r=await editor(JSON.stringify({campaign:true,planner:true,season,days,product,slot,version,brief:brief.trim()}),"application/json");
 if(r.source!=="openai"||!Array.isArray(r.campaign))return {error:r.error||"Calendar unavailable."};
 return {series:r.campaign as unknown};
 }catch{return {error:"AI unavailable. Use a seasonal template instead."};}
}

export async function requestSearchText(product:string){
 if(!validId(product))return {error:"Choose a selected product."};
 try{
 const response=await editor(JSON.stringify({seo:true,product}),"application/json");
 if(response.source!=="openai"||!response.seo)return {error:response.error||"No suggestion available."};
 return {seo:response.seo as unknown};
 }catch{return {error:"Unable to suggest search text. Use the keyword ideas instead."}}
}

export async function storeAdvice(days:number){
 if(![7,30,90].includes(days))return {error:"Select a dashboard period."};
 try{
 const r=await editor(JSON.stringify({insights:true,days}),"application/json");
 const points=[r.advice?.homepage,r.advice?.product,r.advice?.reach];
 if(r.source!=="openai"||!points.every(p=>plain(p,200)&&p.trim())||!Number.isSafeInteger(r.views)||r.views<1)return {error:r.error||"Could not verify this advice."};
 return {points:points as string[],views:Number(r.views)};
 }catch{return {error:"Recommendations are unavailable. Your analytics are unchanged."};}
}
