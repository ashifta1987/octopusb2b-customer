// Octopus order costs and the merchant's Octopus checkout records are in scope.
// A match is neither a shopper payment nor evidence of provider settlement.
export const lanes = {
  review:"Needs review", waiting:"Awaiting payment", warehouse:"Warehouse review",
  transit:"In transit", closed:"Closed",
} as const;
export type Lane = keyof typeof lanes;
export type Ticket = {
  number:string; channel:string; created:string; country:string; units:number;
  total:number|null; state:string; payment:string; tracking:boolean;
  items:{sku:string;qty:number}[];
  amounts:{base:number;surcharge:number;charged:number;difference:number}|null;
  lane:Lane; reason:string; next:string; evidence:string;
};
export type OrderSnapshot = {
  checkedAt:number; tickets:Ticket[]; excluded:number; capped:boolean;
};
export type OrderResult = {snapshot:OrderSnapshot} | {error:"owner"|"session"|"unavailable"|"access"|"changed"};
export type Receipt = {
  id:string;org_id:string;store_order_id:string|null;target_type:string;target_id:string;
  status:string;currency:string;base_amount_cents:number;surcharge_cents:number;
  total_amount_cents:number;paid_at:string|null;expires_at:string;
};
type RecordRow = Record<string,unknown>;
const stages=["awaiting_payment","on_hold","processing","shipped","delivered","cancelled","refunded"];
const payments=["unpaid","held","paid","refunded"];
const validDate=(s:unknown):s is string=>typeof s==="string" && Number.isFinite(Date.parse(s));
const cents=(n:unknown):n is number=>typeof n==="number" && Number.isSafeInteger(n) && n>=0;
const key=(s:unknown):s is string=>typeof s==="string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(s);
const record=(x:unknown):x is RecordRow=>!!x && typeof x==="object" && !Array.isArray(x);

// The existing RPC is merchant-scoped. Strip buyer details, addresses, tokens,
// notes, wallet information and other unrelated fields before building the queue.
export function orderWindow(data:unknown) {
  if(!record(data) || data.dropship_status!=="on" || !Array.isArray(data.rows) || data.rows.length>200)
    throw Error("Invalid orders");
  const seen=new Set<string>(), numbers=new Set<string>();
  const orders=[];
  for(const r of data.rows as unknown[]){
    if(!record(r)) throw Error("Invalid row");
    if(r.kind==="sample" || r.test_order===true || r.is_test===true) continue;
    if(r.kind!=="store" || r.test_order!==false || !key(r.id) || seen.has(r.id) ||
       typeof r.order_number!=="string" || !/^[\w-]{1,80}$/.test(r.order_number) ||
       numbers.has(r.order_number) || !validDate(r.created_at)) throw Error("Invalid order");
    seen.add(r.id); numbers.add(r.order_number);
    let units=0;
    const items:{sku:string;qty:number}[]=[];
    if(Array.isArray(r.items)) for(const item of r.items as unknown[]){
      if(!record(item) || !cents(item.qty) || !item.qty){units=0;break;}
      units+=item.qty;
      const sku=typeof item.model_no==="string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(item.model_no)
        ? item.model_no : "SKU unavailable";
      items.push({sku,qty:item.qty});
    }
    const country=typeof r.destination_country==="string" && /^[A-Z]{2}$/.test(r.destination_country)
      ?r.destination_country:"";
    const status=typeof r.merchant_status==="string" && stages.includes(r.merchant_status)?r.merchant_status:"unknown";
    const payment=typeof r.payment_state==="string" && payments.includes(r.payment_state)?r.payment_state:"unknown";
    orders.push({
      id:r.id, number:r.order_number, country, created:r.created_at, state:status, payment,
      channel:typeof r.channel==="string" && /^[a-z_]{1,32}$/.test(r.channel)?r.channel:"unknown",
      total:cents(r.total_cents) && r.total_cents>0?r.total_cents:null,
      items:units && Number.isSafeInteger(units)?items:[],
      units:Number.isSafeInteger(units)?units:0, tracking:typeof r.track_token==="string" && !!r.track_token.trim(),
      refunded:cents(r.refunded_cents)?r.refunded_cents:null,
      cancelled:!!r.cancelled_at, delivered:!!r.delivered_at,
      hold:!!(r.hold_code || r.problem_code || r.address_issue || r.other_items || r.last_charge_error ||
        (r.cancel_state && r.cancel_state!=="none")),
    });
  }
  return {orders,excluded:data.rows.length-orders.length,capped:data.rows.length===200};
}
type Window = ReturnType<typeof orderWindow>;
type Row = Window["orders"][number];

function reconcile(row:Row,receipts:Receipt[],now:number):Ticket {
  const {id,hold,cancelled,delivered,refunded,...safe}=row;
  const {total,state,payment,tracking,units,country}=safe;
  const money=receipts.filter(r=>r.status==="paid" || r.status==="refunded");
  const pending=receipts.filter(r=>r.status==="pending" && Date.parse(r.expires_at)>now);
  const evidence=money.length>1 ? "Multiple payment records" : !money.length ?
    pending.length ? "Payment pending" : receipts.length ? "No completed payment" : "No linked checkout" :
    money[0].status==="refunded" ? "Refund recorded" : "Payment recorded";
  let amounts:Ticket["amounts"]=null;
  function ticket(lane:Lane,reason:string,next:string,label=evidence):Ticket {
    return {...safe,lane,reason,next,evidence:label,amounts};
  }
  const review=(reason:string,next="Ask Finance to compare the order and payment records.")=>ticket("review",reason,next);
  if (money.length>1 || pending.length>1 || (money.length && pending.length))
    return review("Conflicting payment attempts");
  if(receipts.some(r=>r.target_type!=="dropship_order" || r.target_id!==id ||
     !["paid","pending","expired","cancelled","refunded"].includes(r.status) ||
     (r.status==="pending" && !validDate(r.expires_at)) ||
     (r.status!=="paid" && r.status!=="refunded" && r.paid_at!==null)))
    return review("Inconsistent checkout records");
  const entry=money[0] ?? pending[0];
  if(entry){
    if(entry.currency!=="USD") return review("Currency needs review");
    if (!total || !cents(entry.base_amount_cents) || !cents(entry.surcharge_cents) ||
        !cents(entry.total_amount_cents)) return review("Invalid checkout amount");
    amounts={base:entry.base_amount_cents,surcharge:entry.surcharge_cents,charged:entry.total_amount_cents,
      difference:entry.base_amount_cents-total};
    if(amounts.difference!==0 || amounts.charged!==amounts.base+amounts.surcharge)
      return review("Amount mismatch");
    if(money.length && (!validDate(entry.paid_at) || Date.parse(entry.paid_at)>now))
      return review("Missing or invalid payment date");
  }
  if(state==="unknown" || payment==="unknown" || refunded===null || row.channel==="unknown")
    return review("Incomplete order information");
  if((cancelled && state!=="cancelled" && state!=="refunded") || (delivered && state!=="delivered" && state!=="refunded"))
    return review("Conflicting fulfilment status","Ask Operations to verify the latest order status.");
  if(state==="refunded" || payment==="refunded" || entry?.status==="refunded" || refunded>0){
    if(state==="refunded" && payment==="refunded" && entry?.status==="refunded" && refunded===total && !hold)
      return ticket("closed","Refund matched","Retain for Finance review.","Refund matched");
    return review("Refund needs review","Confirm the refund amount and any shipment with Finance.");
  }
  if(state==="cancelled"){
    if(payment!=="unpaid" || entry || tracking) return review("Cancellation needs review");
    return ticket("closed","Cancelled","No shipment expected.");
  }
  if(hold || state==="on_hold")
    return review("Order on hold","Review the order for address, stock or fulfilment issues.");
  if(payment==="held") return review("Funds held","Confirm the hold with Finance before fulfilment.");
  if(payment==="unpaid"){
    if(money.length || state!=="awaiting_payment" || tracking) return review("Payment and order disagree");
    return ticket("waiting",pending.length?"Payment pending":receipts.length?"Payment attempt ended":"Awaiting payment",
      "Wait for payment confirmation. Keep fulfilment on hold.");
  }
  if(!money.length) return review("No matching checkout","Check for wallet, credit or other payment evidence with Finance.");
  if(state==="delivered" && delivered)
    return ticket("closed","Delivered","Keep delivery confirmation with the order.","Amount matched");
  if(state==="shipped" && tracking)
    return ticket("transit","Shipped","Follow delivery with the carrier.","Amount matched");
  if(state==="processing" && !tracking && units && country)
    return ticket("warehouse","Check stock and picking","Confirm allocated units, address and pick status with Warehouse.","Amount matched");
  return review("Fulfilment needs review","Verify shipment, tracking and order details with Operations.");
}

export function reviewOrders(window:Window,receipts:Receipt[],org:string,now=Date.now()): OrderSnapshot {
  const grouped=new Map(window.orders.map(row=>[row.id,[] as Receipt[]]));
  const seen=new Set<string>();
  for(const r of receipts){
    const list=r.store_order_id && grouped.get(r.store_order_id);
    if(!list || r.org_id!==org || !key(r.id) || seen.has(r.id)) throw Error("Invalid checkout scope");
    seen.add(r.id);list.push(r);
  }
  const tickets=window.orders.map(row=>reconcile(row,grouped.get(row.id)!,now));
  return {tickets,checkedAt:now,excluded:window.excluded,capped:window.capped};
}

export function filterOrders(rows:Ticket[],lane:Lane|"all",query:string){
  const term=query.trim().toLowerCase();
  return rows.filter(t=>(lane==="all"||t.lane===lane) &&
    [t.number,t.channel,t.country,t.reason,t.evidence,...t.items.map(i=>i.sku)].some(field=>field.toLowerCase().includes(term)));
}
