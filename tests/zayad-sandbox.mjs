// Phase 6C.1. In-memory only. Never accepts a database URL, gateway or credentials.
// The test driver supplies simulated outcomes, never a customer or MCP tool.
import {createStoreFixture} from "./store-db-fixture.mjs";
import {productId, sku} from "../src/lib/store-mcp.ts";
import {priceProduct} from "../src/lib/store-builder.ts";

const one = async (tx, sql, args=[]) => (await tx.query(sql,args)).rows[0];
const refuse = reason => { throw new Error(reason); };

export async function sandbox() {
  const {db,org,user,sid,variant} = await createStoreFixture();
  await db.exec(`
    create table simulation_orders(
      id uuid primary key default gen_random_uuid(), merchant uuid not null,
      request_key uuid not null, qty int not null check(qty>0),
      cents int not null check(cents>0), status text not null default 'pending'
        check(status in ('pending','paid','declined','cancelled','expired')),
      unique(merchant,request_key)
    );
    create table simulation_receipts(
      event_id uuid primary key, order_id uuid unique references simulation_orders(id)
    );
    create table simulation_publication(
      merchant uuid primary key, product uuid not null, price int not null,
      country text not null, delivery int, published boolean not null
    );
    insert into simulation_publication values ('${org}','${productId}',2599,'GB',300,true);
  `);

  async function review(tx,request) {
    const {qty,country,item}=request;
    if (item!==sku || country!=='GB' || !Number.isSafeInteger(qty) || qty<1 ||
        Object.keys(request).some(k=>!['item','country','qty'].includes(k))) refuse('invalid basket');
    const published=await one(tx,`select price, delivery, store_mcp.product(merchant) as offer
      from simulation_publication where merchant=$1 and product=$2 and published and country=$3
      and store_mcp.allowed(merchant,$4,$5) for update`,[org,productId,country,user,sid]);
    const p=published?.offer;
    if (!p || p.sku!==sku || p.market!==country || p.currency!=='USD' || p.sellable<qty)
      refuse('unavailable');
    if (p.retail_cents!==published.price) refuse('review price');
    // Synthetic cost components. UK delivery is already in the published price.
    const pricing=priceProduct({id:productId,goodsCents:500,handlingCents:22},
      {prices:{[productId]:published.price},feeBp:300},
      new Map([[productId,{cents:published.delivery}]]));
    if (pricing.state!=='ok') refuse('pricing blocked');
    const total=pricing.price*qty;
    if (!Number.isSafeInteger(total) || total>2147483647) refuse('invalid total');
    return {qty,unit:pricing.price,cents:total,currency:'USD',deliveryIncluded:true};
  }

  const quote=request=>db.transaction(tx=>review(tx,request));
  const checkout=(request,key,expectedCents)=>db.transaction(async tx=>{
    const existing=await one(tx,'select * from simulation_orders where merchant=$1 and request_key=$2',[org,key]);
    if (existing) {
      if (request.item!==sku || request.country!=='GB' || request.qty!==existing.qty ||
          existing.cents!==expectedCents || Object.keys(request).length!==3) refuse('conflicting retry');
      return existing;
    }
    const {qty,cents}=await review(tx,request);
    if (cents!==expectedCents) refuse('review price');
    const held=await one(tx,'update simulated_inventory set units=units-$1 where variant=$2 and units>=$1 returning units',[qty,variant]);
    if (!held) refuse('short stock');
    return one(tx,'insert into simulation_orders(merchant,request_key,qty,cents) values($1,$2,$3,$4) returning *',[org,key,qty,cents]);
  });

  const simulate=event=>db.transaction(async tx=>{
    const {mode,id,orderId,status,currency,cents}=event;
    if (mode!=='sandbox' || !['paid','declined','cancelled','expired'].includes(status))
      refuse('invalid simulation');
    const row=await one(tx,'select * from simulation_orders where id=$1 and merchant=$2 for update',[orderId,org]);
    if (!row || row.cents!==cents || currency!=='USD') refuse('unmatched event');
    const prior=await one(tx,'select order_id from simulation_receipts where event_id=$1',[id]);
    if (prior?.order_id===orderId && row.status===status) return row;
    if (prior || row.status!=='pending') refuse('conflicting event');
    await tx.query('insert into simulation_receipts values ($1,$2)',[id,orderId]);
    if (status!=='paid') await tx.query('update simulated_inventory set units=units+$1 where variant=$2',[row.qty,variant]);
    return one(tx,'update simulation_orders set status=$2 where id=$1 returning *',[orderId,status]);
  });

  return {db,quote,checkout,simulate,stock:async()=> (await one(db,'select units from simulated_inventory')).units};
}
