"use server";
import {getViewer} from "@/lib/viewer";
import {builderRows,savedStore} from "@/lib/builder-catalogue";
import {builderParcel} from "@/lib/store-builder-parcel";
import {destinations,validPostcode} from "@/lib/shipping-parcel";
import {themes} from "@/lib/store-design";
import type {StoreProduct} from "@/lib/store-builder";
import type {LiveItem} from "@/components/catalogue/LiveRates";
import {quoteBatch} from "@/lib/quote-batch";
import {priceProduct,type Shipping} from "@/lib/store-builder";
import {domainName} from "@/lib/store-domains";
import {connectDomain,hostingReady} from "@/lib/domain-hosting";
import {issues,feeBp,visibleIds,type Report} from "./model";
import {readDesign} from "@/lib/store-design";
import {readStudio} from "@/lib/studio-content";
import type {Project,Settings,Websites,Addresses} from "./model";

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
 const problem=issues(data);
 if(problem)return {error:problem};
 if(data.workspace){
  const w=data.workspace;
  const design=readDesign(w.design),studio=readStudio(w.studio,data.ids);
  if((w.design&&!design)||(w.studio&&!studio))return {error:"Review your design, collections and page content."};
  const keep=<T,>(v?:Record<string,T>)=>Object.fromEntries(Object.entries(v??{}).filter(([id])=>data.ids.includes(id)));
  data={...data,workspace:{...w,design,studio,items:keep(w.items),quoted:keep(w.quoted)}};
 }
 if(data.workspace?.archived){
  const live=await websites();
  if(!live)return {error:"Could not check publication status. Reload and try again."} as const;
  if(live[id])return {error:"This website is published. Unpublish it before deleting the draft."} as const;
 }
 const result=await db.rpc("ds_projects",{p_id:id,p_revision:revision,p_data:data});
 if(result.error||!result.data)return {error:result.error?.message.includes("STORE_CHANGED")?"This store changed in another tab. Reload before editing.":"Could not save. Check your product selection and owner access."} as const;
 return {project:result.data as Project} as const;
}
export async function marketProducts(country:string,postcode:string,project?:string){
 const {supabase,db}=await access();
 if(!destinations.includes(country)||!validPostcode(country,postcode)||(await db.rpc("ds_projects")).error)return null;
 const {saved}=await savedStore(supabase);
 if(!saved?.can_edit)return null;
 const rows=await builderRows(supabase,saved);
 if(!rows)return null;
 const options:Record<string,string[]>={};
 const gallery:Record<string,string[]>={};
 for(let i=0;i<rows.length;i+=100){
  const result=await db.rpc("ds_project_tools",{p_ids:rows.slice(i,i+100).map(x=>x.row.product_id)});
  if(result.data)Object.assign(gallery,result.data);
  if(project){
   const labels=await db.rpc("ds_project_tools",{p_project:project,p_ids:rows.slice(i,i+100).map(x=>x.row.product_id)});
   if(labels.data)Object.assign(options,labels.data)
  }
 }
 const products:(StoreProduct&{units?:number|null;warehouse?:{qc:boolean|null;ready:boolean;samples:boolean};options?:string[];gallery?:string[]})[]=[],items:LiveItem[]=[],held:string[]=[];
 for(const {row:r,status,offer,stock} of rows){
  if(!status.eligible||!offer||r.processing_cents==null||offer.minQty!==1){held.push((offer?.title||"Item")+" · "+status.label);continue}
  products.push({options:options[r.product_id],units:stock?.own_units,warehouse:stock?{qc:stock.qc_passed,ready:stock.ready_to_ship,samples:stock.samples_available}:undefined,gallery:gallery[r.product_id]??[offer.image],id:r.product_id,title:offer.title,category:r.category??"",description:offer.description,minQty:1,goodsCents:offer.goods,handlingCents:r.processing_cents,image:offer.image});
  items.push(builderParcel(r,country,postcode));
 }
 return {products,items,held};
}

export async function websites(){
 const {db}=await access();
 const {data,error}=await db.rpc("ds_website_manage",{p_action:"list"});
 return error?null:data as Websites;
}

export async function changeWebsite(action:"publish"|"unpublish",id:string,revision:number,expected:number|null):Promise<{sites:Websites}|{error:string}>{
 if(action!=="publish"&&action!=="unpublish")return {error:"Unknown action."};
 const {db}=await access();
 if(action==="publish"){
  const p=(await listProjects())?.find(x=>x.id===id&&x.revision===revision);
  if(!p)return {error:"Reload to review the latest draft."};
  const d=p.data;
  if(issues(d)||!visibleIds(d).length||d.workspace?.archived)return {error:"Check your public details and visible products."};
  const cat=await marketProducts(d.country,d.postcode);
  const items=cat?.items.filter(i=>d.ids.includes(i.id)&&i.parcel);
  if(!cat||!items?.length||items.length!==d.ids.length)return {error:"Review product availability before publishing."};
  const res=await quoteBatch(JSON.stringify({items}));
  if(!res.ok)return {error:"Delivery verification failed. Please try again."};
  const {results}=await res.json();
  const shipping=new Map<string,Shipping>();
  for(const r of results){
   if(r.status===200&&Number.isSafeInteger(r.cheapest?.priceMinor)&&r.cheapest.priceMinor>=0)
    shipping.set(r.id,{cents:r.cheapest.priceMinor,daysMin:r.cheapest.daysMin,daysMax:r.cheapest.daysMax});
  }
  for(const key of d.ids){
   const product=cat.products.find(x=>x.id===key);
   const rate=shipping.get(key);
   const price=product&&priceProduct(product,{prices:d.prices,feeBp:Math.max(300,feeBp(d))},shipping);
   if(!product||!rate||!price||price.state!=="ok"||(d.workspace?.quoted?.[key]!=null&&rate.cents!==d.workspace.quoted[key])||
    (price.profit??0)-Math.round((d.workspace?.ad??0)*100)-Math.ceil((price.price??0)*(d.workspace?.tax??0)/100)<(price.price??0)*(d.workspace?.minimum??15)/100)
    return {error:"Delivery or profitability changed. Reopen pricing and save the current quotes."};
  }
 }
 const r=await db.rpc("ds_website_manage",{p_action:action,p_project:id,p_revision:revision,p_expected:expected});
 if(r.error||!r.data){
  const msg=r.error?.message||"";
  return {error:msg.includes("STORE_CHANGED")?"This website changed. Reload before continuing.":msg.includes("CHECK_BRAND")?"Review your website name and headline.":"Could not change visibility. Check access, products and prices."};
 }
 return {sites:r.data as Websites};
}

export async function addresses(){
 const {db}=await access();
 const {data,error}=await db.rpc("ds_site_addresses");
 return error?null:data as Addresses;
}
export async function saveAddress(project:string,name:string,domain:string,previous:string):Promise<{addresses:Addresses}|{error:string}>{
 const {db}=await access();
 const slug=name.trim().toLowerCase(),host=domainName(domain);
 if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)||slug.length<3||slug.length>60||["domain","admin","support","checkout","login","octopusb2b"].includes(slug))
  return {error:"Use 3–60 letters, digits or single hyphens. Choose a non-reserved name."};
 if(domain.trim()&&(!host||host.length>240||host==="zayad.ygasoap.com"))return {error:"Enter a valid custom hostname without https:// or a path."};
 const r=await db.rpc("ds_site_addresses",{p_project:project,p_name:slug,p_domain:host,p_previous:previous});
 if(r.error||!r.data)return {error:r.error?.message.includes("NAME_TAKEN")?"This URL name is already reserved. Try another.":"Could not save this address. Reload to check for changes."};
 return {addresses:r.data as Addresses};
}
export async function checkHosting(project:string){
 const sites=await websites();
 if(!sites||!Object.hasOwn(sites,project))return false;
 return hostingReady();
}
export async function checkAddress(project:string,expected:string){
 const a=(await addresses())?.[project];
 if(!a?.domain||!a.challenge||a.domain!==expected)throw Error("Reload your website address.");
 return connectDomain(a.domain,a.challenge,async()=>{
  const {db}=await access();
  const site=(await websites())?.[project];
  if(!site)return false;
  const r=await db.rpc("ds_site_lookup",{p_name:null,p_host:a.domain,p_token:a.challenge});
  return !r.error&&r.data===site.handle;
 });
}


export async function projectReport(id:string):Promise<Report|null>{
 const {db}=await access();
 const r=await db.rpc("ds_project_tools",{p_project:id});
 return r.error?null:r.data as Report;
}

export async function deleteArchivedProject(id:string,revision:number,confirmation:string){
 const {db}=await access();
 if(!/^[0-9a-f]{8}$/.test(confirmation)||confirmation!==id.slice(0,8)||!Number.isSafeInteger(revision))return false;
 const {data,error}=await db.rpc("ds_delete_archived_project",{p_id:id,p_revision:revision,p_confirmation:confirmation});
 return !error&&data===true;
}

export async function changeOriginal(id:string,revision:number,action:"archive"|"restore"|"erase"|"unpublish",code=""){
 const {db}=await access();
 if(!["archive","restore","erase","unpublish"].includes(action)||!Number.isSafeInteger(revision))return null;
 if(action==="erase"&&(!/^[0-9a-f]{8}$/.test(code)||code!==id.slice(0,8)))return null;
 const {data,error}=await db.rpc("ds_original_action",{p_id:id,p_revision:revision,p_action:action,p_code:code});
 if(error||!data)return null;
 const result=data as {revision?:number;deleted?:boolean};
 return action==="erase"?result.deleted===true:result.revision===revision+1;
}
