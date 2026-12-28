"use server";

import { storeOwner } from "@/lib/store-owner.server";
import { rpc } from "@/lib/rpc";
import { orderWindow, reviewOrders, type Receipt, type OrderResult } from "@/lib/store-order-review";

const columns="id,org_id,store_order_id,target_type,target_id,status,currency,base_amount_cents,surcharge_cents,total_amount_cents,paid_at,expires_at";

// No caller-selected order IDs, organisation, totals or provider access.
export async function loadMerchantOrders(scope:string):Promise<OrderResult>{
  try {
    const owner=await storeOwner(scope);
    if (owner.error) return {error:owner.error};
    if (!owner.companyVerified || !owner.dropshippingActive) return {error:"access"};
    const {org,supabase}=owner;
    async function orders(){
      const result=await rpc(supabase,"ds_orders_page");
      if(result.error) throw Error("Order lookup failed");
      return orderWindow(result.data);
    }
    const window=await orders();
    const rows:Receipt[]=[];
    // Bound URL length. An incomplete result must never look like an unmatched payment.
    for(let i=0;i<window.orders.length;i+=25){
      const ids=window.orders.slice(i,i+25).map(x=>x.id);
      const {data,error,count}=await supabase.from("payment_checkouts")
        .select(columns,{count:"exact"}).eq("org_id",org).in("store_order_id",ids)
        .limit(501).returns<Receipt[]>();
      if(error || !Array.isArray(data) || count!==data.length || data.length>500 ||
         data.some(r=>!r.store_order_id || !ids.includes(r.store_order_id))) return {error:"unavailable"};
      rows.push(...data);
    }
    if (window.orders.length) {
      const after=await storeOwner(scope);
      if ("error" in after || after.org!==org || !after.companyVerified || !after.dropshippingActive ||
          JSON.stringify(await orders())!==JSON.stringify(window)) return {error:"changed"};
    }
    return {snapshot:reviewOrders(window,rows,org)};
  }catch{
    return {error:"unavailable"};
  }
}
