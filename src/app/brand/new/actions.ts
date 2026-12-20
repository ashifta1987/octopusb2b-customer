"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {countries,methods,packs,surfaces,type Product} from "../options";
import {isObj} from "@/lib/untyped";
import { rpc } from "@/lib/rpc";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type ArtworkRoute = "send_ready" | "design_for_me" | "logo_only";

/**
 * Start a Make My Brand job — create_brand_project(p), payload per BRIEF §3b.
 * WRITE, wired, not exercised. Only the documented keys are sent.
 * Logos are uploaded by the browser to `brand-logos/<org_id>/…` first; every
 * path must start with the org id or the function raises BAD_LOGO_PATH, so
 * this action re-checks that before calling.
 */
export async function startBrandJob(input: {
  productId: string;
  productLink: string;
  brandName: string;
  artworkRoute: ArtworkRoute;
  logoPaths: string[];
  neededBy: string; quantity:string;method:string;packaging:string;colours:string;carriers:string[];markets:string[];destination:string;country:string;notes:string;target:string;orgId:string;
}): Promise<{ ok: boolean; message: string; ref?:string }> {
  const brand = input.brandName.trim();
  const link = input.productLink.trim();
  const product = UUID.test(input.productId) ? input.productId : "";
  if (!product && !link) return { ok: false, message: "Say which product to brand — a catalogue product or a link." };
  if (link && !/^https?:\/\//i.test(link)) return { ok: false, message: "The product link should start with https://." };
  if (!brand) return { ok: false, message: "Add the brand name." };
  if (brand.length > 120) return { ok: false, message: "Keep the brand name to 120 characters." };
  if (!["send_ready", "design_for_me", "logo_only"].includes(input.artworkRoute)) return { ok: false, message: "Choose how the artwork comes to us." };
  if (input.neededBy && input.neededBy < new Date().toISOString().slice(0, 10)) return { ok: false, message: "The needed-by date cannot be in the past." };

  const supabase = await createClient();
  const { data: org } = await rpc(supabase, "my_org_id");
  if (!org) return { ok: false, message: "Your account is still being set up. Reload the page and try again." };
  if (input.logoPaths.some((p) => !p.startsWith(`${org}/`))) return { ok: false, message: "A logo upload went to the wrong place. Remove it and upload it again." };

  const n=Number(input.quantity);
  if(org!==input.orgId || !Number.isSafeInteger(n)||n<1||n>2147483647||!Object.prototype.hasOwnProperty.call(methods,input.method)||!Object.prototype.hasOwnProperty.call(packs,input.packaging)||!input.carriers.length||input.carriers.some(x=>!surfaces.includes(x))||!input.markets.length||input.markets.some(x=>!countries.includes(x))||!["warehouse","bulk"].includes(input.destination)||(input.destination==="bulk"&&!countries.includes(input.country))||input.notes.length>1800||input.colours.length>300||link.length>500||input.logoPaths.length>8||input.logoPaths.some(x=>x.includes("..")||x.split("/").length!==2)||input.target&&!/^\d{1,9}(\.\d{1,2})?$/.test(input.target))
    return {ok:false,message:"Review the product, customization and delivery details before submitting."};
  const p = {
    quantity:n,markets:input.markets,method:input.method,packaging:input.packaging,colours:input.colours.trim(),brand_carriers:input.carriers,stock_destination:input.destination,bulk_country:input.destination==="bulk"?input.country:"",
    note:[input.target?"Target unit price (USD) "+input.target:"",input.notes.trim()].filter(Boolean).join("\n"),
    ...(product ? { product_id: product } : { product_link: link }),
    brand_name: brand,
    artwork_route: input.artworkRoute,
    logo_paths: input.logoPaths,
    ...(input.neededBy ? { needed_by: input.neededBy } : {}),
  };
  const { data,error } = await rpc(supabase, "create_brand_project", { p });
  if (error) {
    console.error("[brand-new] create_brand_project failed:", error.message);
    if (error.message.includes("BAD_LOGO_PATH")) return { ok: false, message: "A logo upload went to the wrong place. Remove it and upload it again." };
    return { ok: false, message: "We could not start the job. Nothing was sent — try again." };
  }
  revalidatePath("/brand");
  return {ok:true,message:"Project submitted.",ref:isObj(data)&&typeof data.ref==="string"?data.ref:undefined};
}

export async function searchProducts(term:string):Promise<Product[]> {
 const client=await createClient();
 const {data:{user}}=await client.auth.getUser();
 if(!user)return [];
 const q=term.trim().replace(/[%_*]/g,"").slice(0,80);
 let query=client.from("products").select("id,title,image_url,description").eq("status","live");
 if(q)query=query.ilike("title","%"+q+"%");
 const {data,error}=await query.order("title").limit(12).returns<Product[]>();
 if(error)throw new Error("Product search unavailable");
 return data??[];
}
