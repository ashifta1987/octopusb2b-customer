import type { StoreOrder } from "@/lib/storeorders";
import Link from "next/link";
import {getViewer} from "@/lib/viewer";
import {rpc} from "@/lib/rpc";
import {humanise,orderStatus,money} from "@/lib/status";
import {formatDate} from "@/components/detail";
import {ORDER_COLUMNS,type OrderRow} from "@/lib/types";
import {Pager,withParams} from "@/components/catalogue/parts";

type Entry={ref:string;type:string;title:string;status:string;date:string;total:string;href:string;due:boolean;tracking?:string};
export default async function OrderCentre({source,q,page,due}:{source:string;q:string;page:number;due:boolean}){
  const {supabase,orgIds}=await getViewer();
  const [bulk,store,samples]=await Promise.all([
    supabase.from("orders").select(ORDER_COLUMNS).order("created_at",{ascending:false}).limit(500).returns<OrderRow[]>(),
    supabase.from("store_orders").select("id,order_number,external_order_name,kind,channel,merchant_status,destination_country,total_cents,created_at").order("created_at",{ascending:false}).limit(500).returns<Pick<StoreOrder,"id"|"order_number"|"external_order_name"|"kind"|"channel"|"merchant_status"|"destination_country"|"total_cents"|"created_at">[]>(),
    orgIds.length===1?rpc(supabase,"list_my_dropship_sample_orders",{}):{data:[],error:null},
  ]);
  const entries:Entry[]=[];
  for(const o of bulk.data??[])entries.push({ref:o.code,title:o.title||"Wholesale",type:"Wholesale",status:orderStatus(o.status).label,
    date:o.created_at,total:money(o.total_cents,o.currency),href:"/orders/"+encodeURIComponent(o.code),
    due:orderStatus(o.status).group==="awaiting_payment"&&o.total_cents>o.paid_cents});
  const ids=new Set<string>();
  for(const o of samples.data??[]){
    ids.add(o.store_order_id);
    entries.push({ref:o.order_number,title:o.title_snapshot,type:"Samples",status:humanise(o.merchant_status),tracking:o.tracking_no||"",
      date:o.created_at,total:money(o.total_cents,"USD"),href:"/dropship/orders/"+encodeURIComponent(o.order_number),due:o.merchant_status==="awaiting_payment"});
  }
  for(const o of store.data??[]){
    if(ids.has(o.id))continue;
    entries.push({ref:o.order_number,title:[o.external_order_name,humanise(o.channel||""),o.destination_country].filter(Boolean).join(" · "),
      type:o.kind==="sample"?"Samples":"Store",status:humanise(o.merchant_status),date:o.created_at,total:money(o.total_cents,"USD"),
      href:"/dropship/orders/"+encodeURIComponent(o.order_number),due:o.merchant_status==="awaiting_payment"});
  }
  const failures=[bulk.error&&"wholesale",store.error&&"store",samples.error&&"sample"].filter(Boolean);
  const types=["All","Wholesale","Store","Samples"];
  const selected=types.includes(source)?source:"All";
  const filtered=entries.filter(o=>(!due||o.due)&&[o.title,o.ref,o.status,o.tracking].join(" ").toLowerCase().includes(q.toLowerCase()));
  const rows=filtered.filter(o=>selected==="All"||selected===o.type).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
  const pages=Math.max(1,Math.ceil(rows.length/20)),current=Math.min(page,pages);
  const url=(kind:string,n=1)=>withParams("/orders",{source:kind,q,due:due?"1":undefined,page:n===1?undefined:n});
  return <section className="mt-4">
    {failures.length>0&&<p role="alert" className="rounded-lg bg-amber-50 p-3">Could not load {failures.join(", ")} orders. Totals are incomplete. <a className="underline" href={url(selected)}>Retry</a></p>}
    <form action="/orders" className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-white p-3 text-sm">
      <input type="hidden" name="source" value={selected}/>
      <input className="min-h-11 min-w-0 grow basis-60 rounded-lg border border-line px-3" type="search" aria-label="Search orders" name="q" maxLength={100} placeholder="Order number, product or status" defaultValue={q}/>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="due" value="1" defaultChecked={due}/> Awaiting payment</label>
      <button className="min-h-11 rounded-lg bg-navy px-5 font-semibold text-white">Search</button>
      {(q||due)&&<Link className="underline" href={withParams("/orders",{source:selected})}>Clear</Link>}
    </form>
    <div className="portal-shortcuts my-4">{types.map(t=><Link key={t} prefetch={false} aria-current={selected===t?"page":undefined} href={url(t)}
      className="rounded-lg border border-line bg-white px-3 py-3 text-sm font-semibold aria-[current=page]:bg-navy aria-[current=page]:text-white">
      {t} · {filtered.filter(o=>t==="All"||o.type===t).length}</Link>)}</div>
    {!rows.length?<p className="rounded-xl bg-white p-5">{failures.length?"No matches in available orders.":entries.length?"No orders match these filters.":"Orders for fulfilment will appear here."} <Link href={entries.length?"/orders":"/sourcing"} className="underline">{entries.length?"Show all":"Browse products"}</Link></p>:
    <ul className="divide-y divide-slate-200 rounded-xl border border-line bg-white">{rows.slice((current-1)*20,current*20).map(o=>
      <li key={o.href}><Link prefetch={false} className="flex flex-wrap items-center gap-3 p-4 text-sm hover:bg-slate-50" href={o.href}>
        <div className="min-w-0 grow basis-56"><span className="text-xs text-slate-600">{o.type} · {formatDate(o.date)}</span>
          <strong className="block break-words">{o.ref}</strong><span className="block truncate">{o.title}</span>
          {o.tracking&&<span className="block break-all text-xs">Tracking · {o.tracking}</span>}</div>
        <span className={o.due?"rounded-md bg-amber-50 px-2 py-1 font-semibold text-amber-900":"text-slate-600"}>{o.status}</span>
        <strong className="ml-auto whitespace-nowrap tabular-nums">{o.total} →</strong>
      </Link></li>)}</ul>}
    {pages>1&&<Pager page={current} pages={pages} hrefFor={n=>url(selected,n)}/>}
    {((bulk.data?.length??0)>=500||(store.data?.length??0)>=500)&&<p className="mt-3 text-sm">Showing up to the latest 500 orders per source.</p>}
  </section>;
}
