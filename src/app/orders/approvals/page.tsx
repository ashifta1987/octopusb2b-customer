import { SourcingSteps } from "@/components/SourcingSteps";
import {Monthly} from "@/components/PurchaseControls";
import {Shell} from "@/components/shell/Shell";
import {Card,PageHead,formatDate} from "@/components/detail";
import {ButtonLink,LoadFailed} from "@/components/catalogue/parts";
import {SupportForm as PurchaseForm} from "@/app/support/SupportForm";
import type {FormState} from "@/components/forms";
import {getViewer} from "@/lib/viewer";
import {purchase} from "@/lib/purchase";
import {money,humanise} from "@/lib/status";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";

const path="/orders/approvals";
const field="mt-1 block w-full min-w-0 rounded border border-slate-300 bg-white p-2 text-sm";
async function change(org:string,employee:string,quote:string,request:string,_:FormState,form:FormData):Promise<FormState>{
 "use server";
 const {user,orgIds,supabase}=await getViewer();
 const failed={ok:false,message:"Couldn’t confirm this change. Refresh the page and check your permissions."};
 if(!user||!orgIds.includes(org))return failed;
 if(employee){
   const raw=String(form.get("amount")??"").trim();
   const currency=String(form.get("currency")??"").trim().toUpperCase();
   const cents=Math.round(Number(raw)*100);
   if(!/^\d+(\.\d{1,2})?$/.test(raw)||!Number.isSafeInteger(cents)||!/^[A-Z]{3}$/.test(currency))
    return {ok:false,message:"Use a three-letter currency and a nonnegative amount with at most two decimals."};
   const result=await purchase(supabase,"limit",{org,employee,cents,currency});
   if(!result.data?.ok)return failed;
 }else{
   const note=String(form.get("note")??"").trim();
   if(!note||note.length>500)return {ok:false,message:"Give a reason in 1–500 characters."};
   const result=await purchase(supabase,"decline",{quote,request,note});
   if(!result.data?.ok)return failed;
 }
 revalidatePath(path);
 redirect(path+(employee?"?limit=1":"?declined=1"));
}

async function Company({org,multiple}:{org:string;multiple:boolean}){
 const {supabase}=await getViewer();
 const {data}=await purchase(supabase,"queue",{org});
 if(!data)return <LoadFailed what="Purchase approvals"/>;
 const owner=data.role==="owner";
 const name=multiple?(await supabase.from("organizations").select("name").eq("id",org).maybeSingle().returns<{name:string}|null>()).data?.name:null;
 return <section className="space-y-3">
 <h2 className="text-sm font-semibold text-heading">{name && name+" · "}{humanise(data.role)} access</h2>
 <Monthly org={org}/>
 <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,36%)]">
 <Card title={owner?"Company purchases":"My purchases"}>
 <p className="text-xs text-slate-600">Pending requests first · up to 100 entries</p>
 {!data.items.length && <div className="mt-4 space-y-3 text-sm"><p>No purchase requests yet. Open a sourcing quote to review the total and available actions.</p><ButtonLink href="/quotes">Review quotes</ButtonLink></div>}
 {data.items.map(i=><article key={i.id} className="space-y-2 break-words border-b py-4 text-sm last:border-0">
 <div className="flex flex-wrap justify-between gap-2 font-semibold"><span>{i.code} · {money(i.amount,i.currency)}</span><span className="rounded bg-blue-50 px-2 text-blue-900">{humanise(i.status)}</span></div>
 <p>{i.person} · {formatDate(i.created_at)}</p>
 {i.note&&<p>Decision · {i.note}</p>}
 <div className="flex flex-wrap gap-2"><ButtonLink primary={i.pending} href={"/quotes/"+encodeURIComponent(i.code)}>{i.pending&&owner?"Review and authorize":"View quote"}</ButtonLink>
 {i.order_code&&<ButtonLink href={"/orders/"+encodeURIComponent(i.order_code)}>View order</ButtonLink>}</div>
 {owner&&i.pending&&<details><summary className="cursor-pointer text-red-800">Decline request</summary>
 <PurchaseForm action={change.bind(null,org,"",i.quote_id,i.id)} submit="Confirm decline"><label>Reason visible to the requester<textarea name="note" required maxLength={500} className={field}/></label></PurchaseForm></details>}
 </article>)}
 </Card>
 <Card title="Per-order spending limits">
 <div className="space-y-3 text-sm">
 <p>Limits apply to individual sourcing quotes including shipping and VAT. Approving creates an order and proforma invoice. Payment is separate.</p>
 <p>Buyers need owner approval for amounts above their limit, a different currency, or a zero or unset limit. Viewers can only request approval. Owners can authorize directly.</p>
 {owner&&!data.members.length&&<p className="rounded bg-blue-50 p-3">No buyers in this company. A company buyer role is required for a spending limit.</p>}
 {data.members.map(m=><div className="break-words border-t pt-3" key={m.id}>
 <strong>{m.name}</strong><p>{m.cents&&m.currency?money(m.cents,m.currency)+" per order":"Approval required for every order"}</p>
 {owner&&<details className="mt-2"><summary className="cursor-pointer font-semibold text-primary">Edit limit</summary>
 <PurchaseForm action={change.bind(null,org,m.id,"","")} submit="Save limit">
 <label className="mt-2 block">Currency code<input required name="currency" maxLength={3} pattern="[A-Za-z]{3}" defaultValue={m.currency??""} placeholder="USD" className={field}/></label>
 <label className="mt-2 block">Amount per order<input required inputMode="decimal" name="amount" defaultValue={((m.cents??0)/100).toFixed(2)} className={field}/></label>
 </PurchaseForm></details>}</div>)}
 <ButtonLink href="/settings#team">Company members</ButtonLink>
 </div></Card>
 </div></section>
}
export default async function Approvals({searchParams}:{searchParams:Promise<{requested?:string;limit?:string;declined?:string}>}){
 const {user,orgIds}=await getViewer();
 if(!user)redirect("/sign-in?next=/orders/approvals");
 const sp=await searchParams;
 return <Shell><PageHead sourcing title="Purchase approvals" actions={<ButtonLink href="/orders">Orders</ButtonLink>}/>
 <SourcingSteps current="Quote" />
 {(sp.requested||sp.limit||sp.declined)&&<p role="status" className="mb-3 rounded bg-blue-50 p-3 text-sm">{sp.requested?"Request sent for owner review.":sp.limit?"Spending limit saved.":"Request declined."}</p>}
 {!orgIds.length&&<p>Join a company to use purchase approvals.</p>}
 {orgIds.map(org=><Company org={org} key={org} multiple={orgIds.length>1}/>)}</Shell>
}