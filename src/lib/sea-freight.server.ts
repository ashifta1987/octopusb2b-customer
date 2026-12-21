import {countryCode} from "@/app/verification/countries";
import {getViewer} from "./viewer";
import {quoteStatus} from "./status";
import {orderFreightStage, projectFreightStage, type FreightContext, type FreightKind} from "./sea-freight";

export type FreightRef = {kind:FreightKind; code:string; qty?:number};
type Params = Record<string,string|string[]|undefined>;

export function freightRef(q:Params):FreightRef | null | false {
  const kinds = (["order","quote","project","pool"] as const).filter(k=>q[k]!==undefined);
  if (!kinds.length) return null;
  const kind=kinds[0], code=q[kind];
  if(q.mode!=="sea" || kinds.length!==1 || typeof code!=="string" || !/^[a-z0-9._-]{1,80}$/i.test(code)) return false;
  if(kind!=="pool") return {kind,code};
  if(typeof q.qty!=="string" || !/^[1-9]\d{0,6}$/.test(q.qty)) return false;
  return {kind,code,qty:Number(q.qty)};
}

type Client = Awaited<ReturnType<typeof getViewer>>["supabase"];
type Destination = {title:string;destination_country:string|null;destination_city:string|null};
type Order = {
  id:string;code:string;title:string;quantity:number;status:string;delivered_at:string|null;
  rfq_id:string|null;quote_id:string|null;pool_id:string|null;incoterm:string|null;shipping_cents:number|null;
};

function terms(incoterm:string|null, freight:number|null) {
  return [incoterm,freight ? "Freight already listed. Check the existing amount before quoting." : ""].filter(Boolean).join(" · ");
}

// Resolve the reference under the buyer's own session at render and submit.
// A link never supplies an address, price or dispatch status.
export async function resolveFreight(db:Client, org:string, ref:FreightRef):Promise<FreightContext|null> {
  const {kind,code}=ref;
  const destination=async (id:string)=> (await db.from("rfqs").select("title,destination_country,destination_city")
    .eq("org_id",org).eq("id",id).maybeSingle().returns<Destination|null>()).data;
  if(kind==="quote"){
    const {data:q}=await db.from("quotes").select("rfq_id,status,valid_until,quantity,shipping_cents,incoterm")
      .eq("code",code).maybeSingle().returns<{rfq_id:string;status:string;valid_until:string|null;quantity:number;shipping_cents:number|null;incoterm:string|null}|null>();
    if(!q || quoteStatus(q.status,q.valid_until).group!=="awaiting") return null;
    const r=await destination(q.rfq_id);
    return r && {reference:"Quote "+code,stage:"estimate",product:r.title,quantity:q.quantity,
      country:countryCode(r.destination_country??""),city:r.destination_city??"",terms:terms(q.incoterm,q.shipping_cents)};
  }
  if(kind==="order"){
    const {data:o}=await db.from("orders").select("id,code,title,quantity,status,delivered_at,rfq_id,quote_id,pool_id,incoterm,shipping_cents")
      .eq("org_id",org).eq("code",code).maybeSingle().returns<Order|null>();
    if(!o) return null;
    const [ship,r,q,p]=await Promise.all([
      db.from("shipments").select("status").eq("order_id",o.id).returns<{status:string}[]>(),
      o.rfq_id ? destination(o.rfq_id) : null,
      o.quote_id ? db.from("quotes").select("code").eq("id",o.quote_id).maybeSingle().returns<{code:string}|null>() : null,
      o.pool_id ? db.from("pools").select("code").eq("id",o.pool_id).maybeSingle().returns<{code:string}|null>() : null,
    ]);
    const stage=orderFreightStage(o,ship.error?null:ship.data);
    if(!stage) return null;
    const reference=["Order "+code,q?.data && "Quote "+q.data.code,p?.data && "Group "+p.data.code].filter(Boolean).join(" · ");
    return {reference,stage,product:o.title,quantity:o.quantity,country:countryCode(r?.destination_country??""),
      city:r?.destination_city??"",terms:terms(o.incoterm,o.shipping_cents)};
  }
  if(kind==="project"){
    const {data:p}=await db.from("tk_client_projects").select("title,stage,status,city,country")
      .eq("org_id",org).eq("code",code).maybeSingle().returns<{title:string;stage:string;status:string;city:string|null;country:string|null}|null>();
    const stage=p && projectFreightStage(p);
    if(!p || !stage) return null;
    return {reference:"Turnkey project "+code,stage,product:p.title+" (project equipment)",quantity:1,
      country:countryCode(p.country??""),city:p.city??""};
  }
  const {data:pool}=await db.from("pools").select("product_id,min_pledge,filled_qty,target_qty,deadline_at")
    .eq("code",code).eq("status","open").maybeSingle()
    .returns<{product_id:string;min_pledge:number;filled_qty:number;target_qty:number;deadline_at:string}|null>();
  if(!pool || !ref.qty || ref.qty<pool.min_pledge || ref.qty>pool.target_qty-pool.filled_qty || Date.parse(pool.deadline_at)<=Date.now()) return null;
  const {data:product}=await db.from("products").select("title").eq("id",pool.product_id).maybeSingle().returns<{title:string}|null>();
  return product && {reference:"Group "+code,stage:"estimate",product:product.title,quantity:ref.qty};
}
