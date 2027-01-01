"use server";
import {getViewer} from "@/lib/viewer";
import {builderRows,savedStore} from "@/lib/builder-catalogue";
import {builderParcel} from "@/lib/store-builder-parcel";
import {validPostcode} from "@/lib/shipping-parcel";
import {quoteBatch} from "@/lib/quote-batch";
import {priceForMargin} from "@/lib/store-builder";

type Link={id:string;product:string;pending:boolean};
type Suggestion={id:string;cost:number;minimum:number;suggested:number;pending:boolean};
export async function sitePrices(site:string,postcode:string):Promise<Suggestion[]|null>{
 if(typeof site!=="string"||typeof postcode!=="string"||postcode.length>20)return null;
 const {supabase,user,orgIds}=await getViewer();
 if(!user||orgIds.length!==1)return null;
 const db=supabase as unknown as {rpc:(fn:string,args:object)=>Promise<{error:unknown;data:{country:string;rows:Link[]}|null}>};
 const {data,error}=await db.rpc("ds_site_pricing",{site_id:site});
 if(error||!data||!validPostcode(data.country,postcode))return null;
 const {saved}=await savedStore(supabase);
 if(!saved?.can_edit)return null;
 const index=new Map(data.rows.map(x=>[x.product,x]));
 const rows=await builderRows(supabase,saved,new Set(index.keys()));
 if(!rows)return null;
 const ready=rows.filter(r=>r.status.eligible&&r.offer&&r.row.processing_cents!=null);
 const parcels=ready.map(r=>builderParcel(r.row,data.country,postcode)).filter(p=>p.parcel);
 const costs=new Map<string,number>();
 for(let i=0;i<parcels.length;i+=24){
  const r=await quoteBatch(JSON.stringify({items:parcels.slice(i,i+24)}));
  if(!r.ok)return null;
  for(const q of (await r.json()).results){
   const cents=q.cheapest?.priceMinor;
   if(q.status===200&&Number.isSafeInteger(cents)&&cents>0)costs.set(q.id,cents);
  }
 }
 const out:Suggestion[]=[];
 for(const r of ready){
  const id=r.row.product_id,link=index.get(id),delivery=costs.get(id);
  if(!link||delivery==null)continue;
  const cost=r.offer!.goods+r.row.processing_cents!+delivery;
  const minimum=priceForMargin(cost,300,1500),base=priceForMargin(cost,300,3000);
  if(!minimum||!base)continue;
  const suggested=Math.ceil((base+1)/100)*100-1;
  if(suggested<=99999999)out.push({id:link.id,cost,minimum,suggested,pending:link.pending});
 }
 return out;
}
