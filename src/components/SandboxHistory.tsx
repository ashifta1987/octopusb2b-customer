import Link from "next/link";
import { getViewer } from "@/lib/viewer";
import type { TestInvoice } from "./catalogue/SampleInvoice";

type Row = {
  ref:string; paid_at:string; item:string; country:string; service:string; amount:number;
  goods:number; packing:number; fee:number; shipping:number; vat:number; qty:number; mailed_at:string|null;
};
export async function readTestInvoices(ref?:string) {
  const {supabase,user,orgIds}=await getViewer();
  if(!user || orgIds.length!==1) return [];
  const rpc = supabase.rpc.bind(supabase) as unknown as (name:string,args:{p_ref:string|null})=>PromiseLike<{data:Row[]|null;error:unknown}>;
  const {data,error}=await rpc("my_sample_test_documents",{p_ref:ref??null});
  if(error || !Array.isArray(data)) return null;
  return data;
}
export function testInvoice(d:Row):TestInvoice {
  return {ref:d.ref,issued:new Date(d.paid_at).toISOString().slice(0,10),product:d.item,total:d.amount,destination:d.country,service:d.service,
    lines:[["Goods · Qty "+d.qty,d.goods],["Pick & pack",d.packing],["Sample fee",d.fee],["Shipping",d.shipping],
      ...(d.vat ? [["VAT",d.vat] as [string,number]]:[])]};
}
export async function SandboxHistory({orders=false}:{orders?:boolean}) {
  const rows=await readTestInvoices();
  if(!rows)return <p role="status">Test receipts are temporarily unavailable.</p>;
  if(!rows.length)return null;
  return <section className="my-4 min-w-0 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-navy sm:p-4">
    <h2 className="font-bold">{orders?"Sample checkout history":"Sample test invoices"}</h2>
    <p className="mt-1 text-xs">Airwallex sandbox · No charge or shipment</p>
    <ul className="mt-3 max-h-96 divide-y divide-blue-100 overflow-y-auto rounded-lg bg-white">
      {rows.map(d=><li key={d.ref} className="flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="min-w-0 flex-1 basis-56 break-words">
          <span className="text-xs font-semibold text-emerald-800">Test payment confirmed · {d.paid_at.slice(0,10)}</span>
          <h3 className="my-1 font-semibold">{d.item}</h3>
          <p className="text-xs">Qty {d.qty} · US$ {(d.amount/100).toFixed(2)} · Ref {d.ref.slice(0,8)}</p>
          {d.mailed_at && <p className="mt-1 text-xs text-[#425573]">Confirmation email sent</p>}
        </div>
        <Link className="inline-flex min-h-12 items-center rounded-lg bg-navy px-4 text-white" href={"/invoices/sandbox/"+d.ref}>
          {orders?"View receipt":"View invoice"}
        </Link>
      </li>)}
    </ul>
  </section>;
}
