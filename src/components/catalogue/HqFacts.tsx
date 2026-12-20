import "server-only";
import { createClient } from "@supabase/supabase-js";

export type Stock = {
  product_id:string; own_units:number|null; qc_passed:boolean|null;
  ready_to_ship:boolean; samples_available:boolean;
};
type PackageInfo = {
  description:string|null; weight_g:number|null; length_cm:number|null;
  width_cm:number|null; height_cm:number|null; ship_from:string|null;
};

// Supplement existing customer results only. The public view accepts anonymous
// requests and never supplies the customer's eligibility, pricing or permissions.
function published() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession:false, autoRefreshToken:false, detectSessionInUrl:false },
  });
}

export async function publicStock(search:string,page:number) {
  const map = new Map<string,Stock>();
  const {data} = await published().rpc("public_catalogue_cards",{p_search:search,p_page:page})
    .abortSignal(AbortSignal.timeout(3500));
  if (Array.isArray(data)) for (const row of data as Stock[]) map.set(row.product_id,row);
  return map;
}

export async function productStock(ids:string[]) {
  const map=new Map<string,Stock>();
  const db=published();
  const signal=AbortSignal.timeout(5000);
  for(let i=0;i<ids.length;i+=24) {
    const {data}=await db.rpc("public_offer_statuses",{p_ids:ids.slice(i,i+24)}).abortSignal(signal);
    if(Array.isArray(data)) for(const row of data as Stock[]) map.set(row.product_id,row);
    if(signal.aborted) break;
  }
  return map;
}

export async function publicDetails(id:string) {
  const db=published();
  const signal=AbortSignal.timeout(3500);
  const [stock,info]=await Promise.all([
    db.rpc("public_offer_card",{p_id:id}).abortSignal(signal),
    db.rpc("public_sample_shipping_details",{p_id:id}).abortSignal(signal),
  ]);
  return {
    stock: (stock.data as Stock[] | null)?.find(row=>row.product_id===id),
    info: (info.data as PackageInfo[] | null)?.[0],
  };
}

export function Availability({item}:{item?:Stock}) {
  if (!item) return null;
  const clear = item.qc_passed !== false;
  const labels = [
    [item.own_units==null?"Supplier stock":"Own stock: "+item.own_units.toLocaleString("en-US"),(item.own_units??0)>0],
    [item.qc_passed==null?"QC pending verification":item.qc_passed?"QC passed":"QC failed",item.qc_passed===true],
    [clear && item.ready_to_ship?"Ready to Ship":"Not ready to ship",clear && item.ready_to_ship],
    [clear && item.samples_available?"Samples available":"Samples unavailable",clear && item.samples_available],
  ] as const;
  return <ul className="cc-stock" aria-label="Warehouse availability">{labels.map(([label,yes])=>
    <li key={label} data-ready={label==="Ready to Ship"} data-confirmed={yes}><span aria-hidden>{yes?"✓":"–"}</span>{label}</li>)}</ul>;
}

export function ParcelFacts({info}:{info?:PackageInfo}) {
  if (!info) return null;
  const dims=[info.length_cm,info.width_cm,info.height_cm];
  const origin=info.ship_from && /^[A-Z]{2}$/.test(info.ship_from)
    ? new Intl.DisplayNames(["en"],{type:"region"}).of(info.ship_from) : null;
  const size=dims.every(v=>v!=null && v>0) ? dims.join(" × ")+" cm" : null;
  if (!size && !origin && !info.weight_g) return null;
  return <dl className="cc-terms cc-parcel">
    {!!info.weight_g && <div><dt>Shipping weight</dt><dd>{info.weight_g} g</dd></div>}
    {size && <div><dt>Package size</dt><dd>{size}</dd></div>}
    {origin && <div><dt>Ships from</dt><dd>{origin}</dd></div>}
  </dl>;
}
