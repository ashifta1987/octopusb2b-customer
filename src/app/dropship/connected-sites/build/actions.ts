"use server";
import {validTheme} from "../../../../lib/theme-bank.ts";
import {getViewer} from "@/lib/viewer";
import {destinations,validPostcode} from "@/lib/shipping-parcel";
import {quoteBatch} from "@/lib/quote-batch";
import {marketProducts} from "../../stores/actions";
import {uuidPattern} from "@/lib/mcp-brief";
import {validateSelection,type Market,type Offer,type Created,type RequestPlan} from "@/lib/mcp-pricing";

function valid(m:Market) {
  return typeof m?.name==="string" && m.name.trim().length>0 && m.name.length<=60 &&
    !/[<>\u0000-\u001f]/.test(m.name) && destinations.includes(m.country) &&
    typeof m.postcode==="string" && validPostcode(m.country,m.postcode);
}

async function catalogue(m:Market,selection?:Set<string>) {
  const {supabase,user,orgIds}=await getViewer();
  if(!user||orgIds.length!==1||!valid(m))throw Error();
  const db=supabase as unknown as {rpc:(fn:string,args:object)=>Promise<{error:unknown;data:unknown}>};
  const access=await db.rpc("ds_site_manage",{op:"list"});
  if(access.error||!Array.isArray(access.data))throw Error();
  const inventory=await marketProducts(m.country,m.postcode.trim());
  if(!inventory)throw Error();
  const wanted=(id:string)=>!selection||selection.has(id);
  const parcels=inventory.items.filter(p=>wanted(p.id)&&p.parcel);
  const rates=new Map<string,number>();
  for(let i=0;i<parcels.length;i+=24){
    const response=await quoteBatch(JSON.stringify({items:parcels.slice(i,i+24)}));
    if(!response.ok)throw Error();
    for(const r of (await response.json()).results){
      if(r.status===200&&Number.isSafeInteger(r.cheapest?.priceMinor)&&r.cheapest.priceMinor>0)
        rates.set(r.id,r.cheapest.priceMinor);
    }
  }
  const rows:Offer[]=inventory.products.filter(x=>wanted(x.id)).map(
    ({id,title,category,image,goodsCents,handlingCents,units,warehouse})=>({
      id,title,category,image,goodsCents,handlingCents,units,warehouse,delivery:rates.get(id)??null
    }));
  return {db,rows};
}
export async function loadOffers(m:Market):Promise<Offer[]|null>{
  try{return (await catalogue(m)).rows}catch{return null}
}
export async function buildCatalogue(plan:RequestPlan):Promise<Created|{error:string}>{
  const invalid={error:"Review your market, products and permission to share."};
  const changed={error:"Stock or costs changed. Refresh prices and review your selection."};
  const uncertain={error:"Creation could not be confirmed. Check Connected sites before retrying."};
  try{
    if((plan?.theme!==undefined&&!validTheme(plan.theme))||!valid(plan)||plan.consent!==true||!uuidPattern.test(plan.request)||
      !Array.isArray(plan.selected)||!plan.selected.length||
      plan.selected.some(p=>!p||!uuidPattern.test(p.id)))return invalid;
    const ids=new Set(plan.selected.map(i=>i.id));
    if(ids.size!==plan.selected.length)return invalid;
    const {db,rows}=await catalogue(plan,ids);
    const products=validateSelection(rows,plan.selected);
    if(!products)return changed;
    const {data,error}=await db.rpc(plan.theme?"ds_theme_build":"ds_build_catalogue",{
      ...(plan.theme?{p_theme:plan.theme}:{}),
      p_request:plan.request,p_name:plan.name.trim(),p_country:plan.country,p_products:products,p_public:true
    });
    const saved=data as Created|null;
    if(error||!saved||!uuidPattern.test(saved.handle)||!uuidPattern.test(saved.id)||saved.count!==products.length)return uncertain;
    return {handle:saved.handle,id:saved.id,count:saved.count};
  }catch{return uncertain}
}
