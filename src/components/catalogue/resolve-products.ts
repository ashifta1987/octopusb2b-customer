"use server";
import { getViewer } from "@/lib/viewer";
import { customerProducts } from "@/lib/customer-products";
import { PRODUCT_CARD_COLUMNS,type ProductCard } from "@/lib/types";
import { sku,stockChip,unitPriceCents,usd } from "@/lib/dropship";
import { money } from "@/lib/status";

// Local storage holds opaque identifiers only. Resolve current visibility and prices on every open.
export async function resolveSelection(ids:string[]) {
  if(!Array.isArray(ids)||ids.length>6||ids.some(id=>typeof id!=="string"||!/^[wd]:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) throw Error("Invalid selection");
  const {user,supabase}=await getViewer();
  if(!user) throw Error("Sign in again");
  const wholesale=ids.filter(id=>id.startsWith("w:")).map(id=>id.slice(2));
  const products=wholesale.length ? supabase.from("products").select(PRODUCT_CARD_COLUMNS).in("id",wholesale).returns<ProductCard[]>() : Promise.resolve({data:[],error:null});
  const [bulk,stock]=await Promise.all([products,Promise.all(ids.filter(id=>id.startsWith("d:")).map(async id=>{
    const {data,error}=await customerProducts(supabase,{p_id:id.slice(2)});
    if(error) throw Error("Catalogue unavailable");
    return data?.[0];
  }))]);
  if(bulk.error) throw Error("Catalogue unavailable");
  return ids.map(key=>{
    const id=key.slice(2);
    const p=bulk.data?.find(row=>row.id===id);
    if(key.startsWith("w:")&&p) return {key,title:p.title||"Wholesale product",href:"/products/"+encodeURIComponent(p.slug||id),
      type:"Wholesale",price:p.min_price_usd_cents==null?"On request":"From "+money(p.min_price_usd_cents,p.currency),
      minimum:p.moq ? p.moq+" "+(p.unit||"pcs"):"Ask supplier",status:p.ready_to_ship?"Ready to ship":p.lead_time_days?p.lead_time_days+" days lead time":"Ask supplier",detail:p.incoterm||"Terms on request"};
    const d=stock.find(row=>row?.product_id===id);
    if(key.startsWith("d:")&&d) {
      const price=d.goods_cents??unitPriceCents(d);
      return {key,title:d.title||"Dropship product",href:"/dropship-catalogue/"+id,type:"Dropshipping",
        price:price==null?"On request":usd(price),minimum:(d.min_order_qty||1)+" pc",status:stockChip(d).label,detail:sku(d)||"—"};
    }
    return {key,title:"No longer available",href:"",type:"",price:"—",minimum:"—",status:"Unavailable",detail:"—"};
  });
}
