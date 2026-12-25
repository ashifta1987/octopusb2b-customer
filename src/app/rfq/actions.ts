"use server";

import { estimateRequest } from "@/lib/sea-freight";
import { quantity, priceCents } from "./numbers";
import { draftTiming, neededBy } from "./timing";
import { draftScope,readFields } from "./drafts";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";

export async function saveDraft(form:FormData) {
  const context=await draftScope(String(form.get("product_id")??""));
  if(!context) return "Sign in with one company to save drafts.";
  const fields=readFields(Object.fromEntries(form));
  const version=new Date().toISOString();
  const {error}=await context.table.upsert({...context.key,fields,saved_at:version});
  return error ? "Draft could not be saved. Please retry." : {version};
}

export type ActionState = { ok: boolean; message: string; field?: string } | null;

/*
 * Send an RFQ. BRIEF §3C: shop_submit_rfq (catalogue product) or submit_rfq
 * (something not in the catalogue). WRITE — wired, NOT exercised overnight.
 */
export async function sendRfq(_prev: ActionState, form: FormData): Promise<ActionState> {
  const product = String(form.get("product_id") ?? "").trim();
  const title = String(form.get("title") ?? "").trim();
  const qty = quantity(String(form.get("qty") ?? ""));
  const targetRaw = String(form.get("target") ?? "").trim();
  const target = priceCents(targetRaw);
  if (targetRaw && !target) return { ok: false, message: "Enter a positive target price with at most two decimal places.", field: "target" };
  const reference = String(form.get("reference") ?? "").trim();
  if (reference) {
    let url: URL | undefined;
    try { url = new URL(reference); } catch { /* Show field guidance below. */ }
    if (!url || url.protocol !== "https:" || url.username || url.password || reference.length > 1500 || /[\r\n]/.test(reference)) {
      return { ok: false, field: "reference", message: "Use an HTTPS link without login details." };
    }
  }
  // Pages opened before the timing choices existed send only a date.
  const customDate = String(form.get("needed_by") ?? "").trim();
  const timing = draftTiming(form.has("needed_timing") ? String(form.get("needed_timing")) : undefined, customDate);
  const needed = neededBy(timing, customDate);
  if ("error" in needed) return { ok: false, field: "needed_by", message: needed.error };
  const spec = [String(form.get("spec") ?? "").trim(), reference && `Reference: ${reference}`, form.get("sea_estimate")==="yes" && estimateRequest,
    // Catalogue requests carry the choice in their notes; custom ones store only a date.
    !product && needed.text && timing !== "custom" && `Needed by: ${needed.text}`].filter(Boolean).join("\n");
  if (spec.length > 4000) return { ok: false, field: "spec", message: "Shorten the description so the reference and shipping request fit within 4,000 characters." };
  const country = String(form.get("country") ?? "").trim();
  const city = String(form.get("city") ?? "").trim();
  const incoterm = String(form.get("incoterm") ?? "").trim();
  const idem = String(form.get("idem") ?? "") || randomUUID();

  if (!product && !title) return { ok: false, message: "Say what you need.", field: "title" };
  if (!(qty >= 1)) return { ok: false, message: "Enter a whole number of at least 1.", field: "qty" };
  if (!country) return { ok: false, message: "Choose a destination country.", field: "country" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in to send an RFQ." };

  const context=await draftScope(product);
  if(!context) return {ok:false,message:"Sign in with one company before sending a quote request."};
  const files = form.getAll("files").filter((v): v is File => typeof v !== "string" && !!v.name);
  if (files.length > 4 || files.reduce((bytes,f)=>bytes+f.size,0)>2097152)
    return {ok:false,field:"files",message:"Choose up to four files totalling 2 MB or less."};
  const uploads: {name:string;content:string}[]=[];
  for (const f of files) {
    const data=Buffer.from(await f.arrayBuffer());
    const ext=f.name.split(".").pop()?.toLowerCase();
    const magic=ext==="png" ? "89504e470d0a1a0a" : ext==="pdf" ? "255044462d" : ext==="jpg" || ext==="jpeg" ? "ffd8ff" : "";
    if (!magic || data.length<8 || !data.subarray(0,8).toString("hex").startsWith(magic) ||
        f.name.length>160 || /[\/\\\x00-\x1f]/.test(f.name))
      return {ok:false,field:"files",message:"Replace or clear the invalid attachment. Use a valid PDF, JPG or PNG with a filename of up to 160 characters."};
    uploads.push({name:f.name,content:data.toString("base64")});
  }
  // The database commits the files and RFQ together, including any existing RFQ fee.
  const { error } = uploads.length
    ? await (supabase as unknown as {rpc(name:string,args:object):Promise<{error:{message:string}|null}>})
        .rpc("customer_rfq_with_files",{p_form:{product,title,qty,country,city,incoterm,target:target||null,spec,neededBy:product ? needed.text : needed.date,idem},p_files:uploads})
    : product
    ? await rpc(supabase, "shop_submit_rfq", {
        p_product: product,
        p_quantity: qty,
        p_destination_country: country,
        p_idem: idem,
        ...(city ? { p_destination_city: city } : {}),
        ...(incoterm ? { p_incoterm: incoterm } : {}),
        ...(target ? { p_target_price_cents: target } : {}),
        ...(spec ? { p_customisation: [spec] } : {}),
        ...(needed.text ? { p_notes: `Needed by: ${needed.text}` } : {}),
      })
    : await rpc(supabase, "submit_rfq", {
        p_title: title,
        p_details: spec || title,
        p_quantity: qty,
        p_destination_country: country,
        p_idem: idem,
        ...(city ? { p_destination_city: city } : {}),
        ...(incoterm ? { p_incoterm: incoterm } : {}),
        ...(target ? { p_target_price_cents: target } : {}),
        ...(needed.date ? { p_needed_by: needed.date } : {}),
      });

  if (error) {
    if (error.message.includes("KYC_")) return {ok:false,message:"Approval is required. Save your draft and complete business verification."};
    console.error("[rfq] submit failed");
    return {
      ok: false,
      message: "We could not send your RFQ just now. Nothing was sent. If you have not joined a company yet, do that first.",
    };
  }
  const savedAt=String(form.get("draft_version")??"");
  if(savedAt) await context.table.delete().match(context.key).eq("saved_at",savedAt);
  revalidatePath("/requests");
  redirect("/requests?path=rfq");
}
