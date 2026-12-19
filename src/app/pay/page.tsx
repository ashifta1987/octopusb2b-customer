import Link from "next/link";
import { Shell, preloadShell } from "@/components/shell/Shell";
import {ButtonLink,LoadFailed} from "@/components/catalogue/parts";
import {Card,PageHead,formatDate} from "@/components/detail";
import {getViewer} from "@/lib/viewer";
import {NoCompanyState,SignInState} from "@/components/states";
import {humanise,money} from "@/lib/status";
import {orderRefs} from "@/lib/orders";

type Payment={id:string;order_id:string|null;purpose:string;method:string;amount_cents:number;currency:string;status:string;created_at:string;confirmed_at:string|null};
type Due={code:string;status:string;total_cents:number;paid_cents:number;currency:string;deposit_cents:number;balance_due_at:string|null};
export default async function Payments({searchParams}:{searchParams:Promise<{page?:string}>}){
  preloadShell();
 const {user,orgIds,supabase}=await getViewer();
 const heading=<PageHead title="Payments" actions={<><ButtonLink href="/wallet#statements">Statements</ButtonLink><ButtonLink href="/invoices">Invoices</ButtonLink></>}/>;
 if(!user||!orgIds.length)return <Shell>{heading}{!user?<SignInState what="payments"/>:<NoCompanyState what="payments"/>}</Shell>;
 const page=Math.min(100000,Math.max(1,Number.parseInt((await searchParams).page??"1",10)||1));
 const [payments,orders,samples]=await Promise.all([
  supabase.from("payments").select("id,order_id,purpose,method,amount_cents,currency,status,created_at,confirmed_at",{count:"exact"}).in("org_id",orgIds).order("created_at",{ascending:false}).order("id").range((page-1)*30,page*30-1).returns<Payment[]>(),
  supabase.from("orders").select("code,status,total_cents,paid_cents,currency,deposit_cents,balance_due_at").in("org_id",orgIds).in("status",["pi_issued","deposit_pending","balance_pending"]).order("created_at",{ascending:false}).returns<Due[]>(),
  supabase.from("store_orders").select("id,order_number,total_cents").in("org_id",orgIds)
   .eq("kind","sample").eq("payment_state","unpaid").is("cancelled_at",null)
   .order("created_at",{ascending:false}).returns<{id:string;order_number:string;total_cents:number}[]>()
 ]);
 const refs=await orderRefs(supabase,(payments.data??[]).map(p=>p.order_id),"payments");
 const outstanding=(orders.data??[]).filter(o=>o.total_cents>o.paid_cents);
 return <Shell>{heading}
  <div className="space-y-4">
    <Card title="Orders awaiting payment">
      {samples.error?<LoadFailed what="Unpaid samples"/>:samples.data?.map(sample=>
        <article key={sample.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3 text-sm">
          <div><strong>Sample {sample.order_number}</strong><p>Unpaid · {money(sample.total_cents,"USD")}</p></div>
          <ButtonLink href={"/dropship-catalogue/sample/done?order="+sample.id}>Check payment status</ButtonLink>
        </article>)}
      {orders.error?<LoadFailed what="Outstanding orders"/>:!outstanding.length && !samples.data?.length && !samples.error?<p className="text-sm">No orders are awaiting payment.</p>:outstanding.map(o=>
        <article key={o.code} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3 text-sm">
          <div><Link className="font-semibold text-primary underline" href={"/orders/"+encodeURIComponent(o.code)}>{o.code}</Link> · {humanise(o.status)}
          <p>Outstanding {money(o.total_cents-o.paid_cents,o.currency)}{o.status==="deposit_pending"&&" · Deposit remaining "+money(Math.max(0,o.deposit_cents-o.paid_cents),o.currency)}{o.balance_due_at&&" · Balance due "+formatDate(o.balance_due_at)}</p></div>
          <ButtonLink href={"/support/new?payment="+encodeURIComponent(o.code)}>Request payment instructions</ButtonLink>
        </article>)}
    </Card>
    <Card title="Payment history" aside={<Link href="/refund" className="text-primary underline">Refunds</Link>}>
      {payments.error?<LoadFailed what="Payments"/>:!payments.data?.length?<p className="text-sm">No payments on this page.</p>:payments.data.map(p=>{
        const order=p.order_id?refs.get(p.order_id):null;
        return <article key={p.id} className="flex flex-wrap justify-between gap-3 border-b border-line py-3 text-sm">
          <div><strong>{humanise(p.purpose)}</strong>{order&&<> · <Link className="text-primary underline" href={"/orders/"+encodeURIComponent(order.code)}>{order.code}</Link></>}
          <p>{formatDate(p.confirmed_at??p.created_at)} · {humanise(p.method)}</p></div>
          <div><strong>{money(p.amount_cents,p.currency)}</strong><p>{humanise(p.status)}</p></div>
        </article>
      })}
      <div className="mt-3 flex flex-wrap gap-3">
        {page>1&&<ButtonLink href={"/pay?page="+(page-1)}>Previous</ButtonLink>}
        {page*30<(payments.count??0)&&<ButtonLink href={"/pay?page="+(page+1)}>Next</ButtonLink>}
      </div>
    </Card>
  </div>
 </Shell>;
}
