import {Shell} from "@/components/shell/Shell";
import {getViewer} from "@/lib/viewer";
import {rpc} from "@/lib/rpc";
import {isObj} from "@/lib/untyped";
import {money,humanise} from "@/lib/status";
import {redirect} from "next/navigation";
import Link from "next/link";
import {randomUUID} from "node:crypto";

type Choice={product:string;country:string;variant:string;method:string;qty:number;incoterm:string};
const url=(id:string)=>"/dropship-catalogue/"+encodeURIComponent(id)+"/sample";
async function productFor(id:string,country:string){
  const {supabase}=await getViewer();
  const {data}=await rpc(supabase,"get_dropship_product",{p_product_id:id,p_country:country});
  if(!isObj(data)||data.product_id!==id)return null;
  const variants=Array.isArray(data.variants)?data.variants.filter(isObj).filter(v=>v.stock_status!=="out" && typeof v.id==="string"):[];
  const routes=Array.isArray(data.routes)?data.routes.filter(isObj).filter(r=>r.destination_country===country&&typeof r.shipping_method==="string"):[];
  return {variants,routes,title:String(data.title??data.model_no)};
}
async function price(c:Choice){
  const {supabase,user,orgIds}=await getViewer();
  if(!user||orgIds.length!==1||![1,2,3].includes(c.qty))return null;
  const product=await productFor(c.product,c.country);
  if(!product?.variants.some(v=>v.id===c.variant)||!product.routes.some(r=>r.shipping_method===c.method && (r.incoterm||"DDP")===c.incoterm))return null;
  const {data:q}=await rpc(supabase,"get_dropship_order_quote",{p_lines:[{variant_id:c.variant,qty:c.qty}],p_country:c.country,p_method:c.method,p_incoterm:c.incoterm,p_buyer_currency:"USD",p_quote_mode:"order"});
  if(!isObj(q)||q.ok!==true||typeof q.total_cents!=="number"||!Number.isSafeInteger(q.total_cents)||q.total_cents<0)return null;
  const {data:entity}=await rpc(supabase,"current_legal_entity_id",{p_at:new Date().toISOString()});
  if(!entity)return null;
  const vat=await rpc(supabase,"compute_uae_vat",{p_entity:entity,p_org:orgIds[0],p_subtotal_cents:q.total_cents});
  const t=vat.data?.[0];
  if(!t||!Number.isSafeInteger(t.total_cents)||t.total_cents!==q.total_cents+t.vat_cents)return null;
  return {org:orgIds[0],subtotal:q.total_cents,vat:t.vat_cents,total:t.total_cents};
}

export default async function Sample({params,searchParams}:{params:Promise<{product_id:string}>;searchParams:Promise<Record<string,string|undefined>>}){
  const {product_id:id}=await params;
  const sp=await searchParams;
  const {supabase,user,orgIds}=await getViewer();
  if(!user)redirect("/sign-in?next="+encodeURIComponent(url(id)));
  const [markets,history]=await Promise.all([rpc(supabase,"get_dropship_countries"),rpc(supabase,"list_my_dropship_sample_orders",{p_product_id:id})]);
  const countries=(markets.data??[]).filter(m=>m.has_active_routes);
  const country=countries.find(m=>m.country===sp.country)?.country??countries[0]?.country??"";
  const product=country?await productFor(id,country):null;
  const route=product?.routes.find(r=>r.shipping_method===sp.method);
  const choice={product:id,country,method:sp.method??"",variant:sp.variant??"",qty:Number(sp.qty),incoterm:String(route?.incoterm||"DDP")};
  const quote=route&&sp.country===country?await price(choice):null;
  const key=randomUUID();
  const expiry=Date.now()+10*60*1000;
  async function order(form:FormData){
    "use server";
    const back=url(id)+"?country="+encodeURIComponent(country);
    const read=(k:string)=>String(form.get(k)??"").trim();
    if(!quote||Date.now()>expiry||read("agree")!=="yes"||!["name","phone","line1","city"].every(k=>read(k)&&read(k).length<=160))redirect(back+"&result=review");
    const fresh=await price(choice);
    if(!fresh||JSON.stringify(fresh)!==JSON.stringify(quote))redirect(back+"&result=review");
    const viewer=await getViewer();
    const {data,error}=await rpc(viewer.supabase,"create_dropship_sample_order",{p_variant_id:choice.variant,p_qty:choice.qty,p_destination_country:choice.country,p_shipping_method:choice.method,p_incoterm:choice.incoterm,p_buyer_name:read("name"),p_buyer_phone:read("phone"),p_shipping_address:{line1:read("line1"),city:read("city"),state:read("state"),postcode:read("postcode"),country:choice.country},p_idempotency_key:key});
    if(error||!isObj(data)||data.ok!==true)redirect(back+"&result="+(isObj(data)&&data.code==="WALLET_INSUFFICIENT"?"funds":"check"));
    redirect(back+"&result=ordered");
  }
  const css="block w-full rounded border border-blue-200 bg-white p-2";
  return <Shell><div className="mx-auto max-w-3xl space-y-4 text-sm">
    <Link href={"/dropship-catalogue/"+encodeURIComponent(id)} className="text-primary">← View product</Link>
    <h1 className="text-xl font-bold">Order a sample · {product?.title??"Delivery options"}</h1>
    {sp.result && <p className="rounded border bg-white p-3" role="status">{sp.result==="funds"?"Insufficient wallet balance. Review your wallet before ordering.":sp.result==="review"?"Details or pricing changed. Review the quote again.":sp.result==="ordered"?"Check your sample order history below.":"Order not confirmed. Check your order history and account verification before trying again."}</p>}
    {countries.length>0 && <form method="get" className="flex items-end gap-2"><label>Destination<select className={css} name="country" defaultValue={country}>{countries.map(m=><option key={m.country}>{m.country}</option>)}</select></label><button className="rounded border border-blue-600 p-2 text-primary">Update destination</button></form>}
    {orgIds.length===1 && product?.variants.length && product.routes.length ? <form method="get" className="grid gap-3 rounded border bg-white p-4 sm:grid-cols-2">
      <input type="hidden" name="country" value={country}/>
      <label>Variant<select className={css} name="variant" defaultValue={sp.variant}>{product.variants.map(v=><option key={String(v.id)} value={String(v.id)}>{String(v.model_no)} {isObj(v.options)?Object.values(v.options).join(" / "):""}</option>)}</select></label>
      <label>Shipping to {country}<select className={css} name="method" defaultValue={sp.method}>{product.routes.map(r=><option key={String(r.shipping_method)} value={String(r.shipping_method)}>{String(r.shipping_method)} · {String(r.incoterm||"DDP")}</option>)}</select></label>
      <label>Quantity<select className={css} name="qty" defaultValue={sp.qty??"1"}><option>1</option><option>2</option><option>3</option></select></label>
      <button className="self-end rounded bg-blue-800 p-2 text-white">Review delivered price</button>
    </form>:<p>No eligible sample option for this destination or company. <Link href={"/support/new?sample="+id} className="text-primary">Request help</Link></p>}
    {sp.method && !quote && <p role="alert">No confirmed price for this combination. Choose another shipping option.</p>}
    {quote && <form action={order} className="space-y-3 rounded border border-blue-200 bg-white p-4">
      <h2 className="font-bold">Confirm {choice.qty} × {String(product?.variants.find(v=>v.id===choice.variant)?.model_no)} to {country} · {choice.method} · {choice.incoterm}</h2>
      <p>Delivered subtotal {money(quote.subtotal,"USD")} · VAT {money(quote.vat,"USD")} · Total {money(quote.total,"USD")}</p>
      <div className="grid gap-3 sm:grid-cols-2">{[["name","Recipient"],["phone","Phone including country code"],["line1","Street and building"],["city","City"],["state","State or region"],["postcode","Postal code"]].map(([k,label])=><label key={k}>{label}<input name={k} className={css} maxLength={160} required={!["state","postcode"].includes(k)}/></label>)}</div>
      <label className="block"><input required type="checkbox" name="agree" value="yes"/> Place this sample order and charge my USD wallet. Import charges may be due on delivery for non-DDP shipments.</label>
      <button className="rounded bg-blue-800 px-4 py-2 text-white">Order and pay {money(quote.total,"USD")}</button>
    </form>}
    <h2 className="font-bold">Sample order history</h2>
    {history.error?<p>Could not load order history.</p>:history.data?.length?history.data.map(o=><p key={o.store_order_id}>{o.order_number} · {humanise(o.merchant_status)} · {money(o.total_cents,"USD")}</p>):<p>No samples ordered yet.</p>}
  </div></Shell>;
}