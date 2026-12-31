"use server";
import {getViewer} from "@/lib/viewer";
import {builderRows,savedStore} from "@/lib/builder-catalogue";
import {builderParcel} from "@/lib/store-builder-parcel";
import {destinations,validPostcode} from "@/lib/shipping-parcel";
import {themes} from "@/lib/store-design";
import type {StoreProduct} from "@/lib/store-builder";
import type {LiveItem} from "@/components/catalogue/LiveRates";
import type {Project,Settings} from "./model";

async function access(){
 if(!(process.env.VERCEL_ENV === "preview" || process.env.VERCEL_ENV === "production"))throw Error("Hosted websites only");
 const {supabase,user,orgIds}=await getViewer();
 if(!user||orgIds.length!==1)throw Error("Choose one organisation.");
 const db=supabase as unknown as {rpc:(fn:string,args?:object)=>Promise<{data:unknown;error:{message:string}|null}>};
 return {supabase,db};
}
export async function listProjects(){
 const {db}=await access();
 const {data,error}=await db.rpc("ds_projects");
 if(error||!Array.isArray(data))return null;
 return data as Project[];
}
export async function saveProject(id:string,revision:number,data:Settings){
 const {db}=await access();
 if(!destinations.includes(data.country)||!validPostcode(data.country,data.postcode)||!themes.some(t=>t.id===data.preset)||!Number.isInteger(data.target))return {error:"Check your country, postcode, style and margin."} as const;
 const result=await db.rpc("ds_projects",{p_id:id,p_revision:revision,p_data:data});
 if(result.error||!result.data)return {error:result.error?.message.includes("STORE_CHANGED")?"This store changed in another tab. Reload before editing.":"Could not save. Check your product selection and owner access."} as const;
 return {project:result.data as Project} as const;
}
export async function marketProducts(country:string,postcode:string){
 const {supabase,db}=await access();
 if(!destinations.includes(country)||!validPostcode(country,postcode)||(await db.rpc("ds_projects")).error)return null;
 const {saved}=await savedStore(supabase);
 if(!saved?.can_edit)return null;
 const rows=await builderRows(supabase,saved);
 if(!rows)return null;
 const products:StoreProduct[]=[],items:LiveItem[]=[],held:string[]=[];
 for(const {row:r,status,offer} of rows){
  if(!status.eligible||!offer||r.processing_cents==null||offer.minQty!==1){held.push((offer?.title||"Item")+" · "+status.label);continue}
  products.push({id:r.product_id,title:offer.title,category:r.category??"",description:offer.description,minQty:1,goodsCents:offer.goods,handlingCents:r.processing_cents,image:offer.image});
  items.push(builderParcel(r,country,postcode));
 }
 return {products,items,held};
}
