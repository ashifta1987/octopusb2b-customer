import {getViewer} from "@/lib/viewer";
import {money,humanise} from "@/lib/status";
import {Card} from "@/components/detail";
import {SupportForm as Form} from "@/app/support/SupportForm";
import type {FormState} from "@/components/forms";
import {revalidatePath} from "next/cache";
import Link from "next/link";

type Rule={currency:string;cap:number;threshold:number|null;reviewer:string|null;revision:string;spent:number};
type Info={owner:boolean;period:string;reviewers:{id:string;name:string}[];rules:Rule[];items:{label:string;link:string;state:string;kind:string;currency:string;amount:number;note:string|null}[]};
type Check={active:boolean;needed:boolean;signature:string;remaining:number;currency:string;amount:number;stage:string|null;reviewer:boolean;owner:boolean};
type Params=Record<string,unknown>;
const style="mt-1 block w-full min-w-0 rounded border border-slate-300 bg-white p-2 text-sm";
const states:Record<string,string>={review:"First review needed",owner:"Owner approval needed",cleared:"Cleared for purchase",used:"Committed",obsolete:"Review expired",declined:"Declined"};
async function call<T>(name:string,params:Params){
 const {supabase}=await getViewer();
 const rpc=supabase.rpc.bind(supabase) as unknown as (fn:string,args:Params)=>PromiseLike<{data:T|null;error:unknown}>;
 const result=await rpc("portal_budget",{action_name:name,params});
 return result.error?null:result.data;
}
function cents(value:string){
 const n=Math.round(Number(value)*100);
 return /^\d+(\.\d{1,2})?$/.test(value)&&Number.isSafeInteger(n)?n:-1;
}
async function submit(action:string,params:Params,_:FormState,form:FormData):Promise<FormState>{
 "use server";
 const value=(k:string)=>String(form.get(k)??"").trim();
 let input={...params};
 if(action==="save"){
  const cap=cents(value("cap")), currency=value("currency").toUpperCase();
  const threshold=value("threshold")?cents(value("threshold")):null;
  const reviewer=value("reviewer")||null;
  if(cap<0||!/^[A-Z]{3}$/.test(currency)||!form.has("confirm"))return {ok:false,message:"Confirm the budget and enter a valid currency and amount."};
  if((threshold===null)!==(reviewer===null)||threshold!==null&&(threshold<0||threshold>cap))return {ok:false,message:"Select a reviewer and a threshold within budget, or leave both blank."};
  input={...params,cap,currency,threshold,reviewer};
 }
 if(action==="decline")input.note=value("note");
 const result=await call<{ok:boolean}>(action,input);
 if(!result?.ok)return {ok:false,message:"Couldn’t confirm the change. Refresh to check the budget, permissions and latest review."};
 revalidatePath("/orders/approvals");
 revalidatePath("/","layout");
 return null;
}
function Policy({org,info,rule}:{org:string;info:Info;rule?:Rule}){
 return <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold text-primary">{rule?"Edit "+rule.currency+" budget":"Add currency budget"}</summary>
 <Form action={submit.bind(null,"save",{org,revision:rule?.revision??null})} submit="Save monthly budget">
 <div className="mt-3 grid gap-3 sm:grid-cols-2">
 <label>Currency<input className={style} name="currency" required pattern="[A-Za-z]{3}" defaultValue={rule?.currency} readOnly={!!rule} placeholder="USD"/></label>
 <label>Monthly cap<input className={style} name="cap" inputMode="decimal" required defaultValue={rule?(rule.cap/100).toFixed(2):""}/></label>
 <label>First reviewer<select className={style} name="reviewer" defaultValue={rule?.reviewer??""}><option value="">Budget only</option>{info.reviewers.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
 <label>Two approvals from<input className={style} name="threshold" inputMode="decimal" defaultValue={rule?.threshold!=null?(rule.threshold/100).toFixed(2):""} placeholder="Optional"/></label>
 </div>
 <p className="my-2">A buyer or owner reviews first. A different owner gives final clearance. Enter 0 for every transaction. {info.reviewers.length===0&&"Add a buyer or second owner to enable two levels."}</p>
 <label><input type="checkbox" required name="confirm"/> Apply immediately, including automatic dropship charges. Saving resets open clearances for this currency. A zero cap blocks positive purchases.</label>
 </Form></details>;
}
export async function Monthly({org}:{org:string}){
 const info=await call<Info>("dashboard",{org});
 if(!info)return <p role="alert">Monthly controls unavailable. Reload before ordering.</p>;
 return <Card title={"Monthly budgets · "+info.period.slice(0,7)+" UTC"}>
 <p className="text-sm">Sourcing orders, Turnkey and Brand quote acceptances, and Dropshipping charges share a cap per configured currency. Tracking starts when enabled and resets on the first day of each UTC month. Refunds do not replenish it. Other currencies remain uncapped. Brand totals round up to the nearest cent.</p>
 {!info.rules.length&&<p className="mt-3 text-sm font-semibold">No monthly caps configured.</p>}
 {info.rules.map(r=><div key={r.currency+ r.revision} className="mt-3 rounded border border-blue-200 p-3 text-sm">
 <strong>{money(r.spent,r.currency)} committed of {money(r.cap,r.currency)}</strong> · {money(Math.max(0,r.cap-r.spent),r.currency)} remaining
 <progress aria-label={r.currency+" budget usage"} className="my-2 block w-full accent-blue-800" max={r.cap||1} value={Math.min(r.spent,r.cap||1)}/>
 {r.threshold!==null&&<p>Two approvals from {money(r.threshold,r.currency)} {info.owner&&" · "+(info.reviewers.find(p=>p.id===r.reviewer)?.name??"Select a new reviewer")}</p>}
 {info.owner&&<Policy org={org} info={info} rule={r}/>}</div>)}
 {info.owner&&<Policy key={info.rules.length} org={org} info={info}/>}
 <h3 className="mt-4 font-semibold">Cross-module reviews</h3>
 {!info.items.length&&<p className="text-sm">No reviews this month.</p>}
 {info.items.map((r,i)=><div key={i} className="mt-2 flex flex-wrap justify-between gap-2 border-t pt-2 text-sm"><Link href={r.link} className="font-semibold text-primary">{humanise(r.kind)} · {r.label} →</Link><span>{money(r.amount,r.currency)} · {states[r.state]}</span>{r.note&&<p className="w-full break-words">{r.note}</p>}</div>)}
 </Card>;
}
export async function PurchaseGate({kind,id}:{kind:string;id:string}){
 const g=await call<Check>("check",{kind,ref:id});
 if(!g)return <p className="text-sm">Budget review unavailable. Refresh before proceeding.</p>;
 if(!g.active)return null;
 const input={kind,ref:id,signature:g.signature};
 const over=g.amount>g.remaining;
 const action=!g.stage?"request":g.stage==="review"&&g.reviewer?"first":g.stage==="owner"&&g.owner?"final":null;
 return <section className="my-3 space-y-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-heading">
 <Link href="/orders/approvals" className="font-semibold text-primary">Monthly budget · {money(g.remaining,g.currency)} remaining</Link>
 {over?<p role="alert">This purchase exceeds the remaining budget. Contact the company owner.</p>:g.needed&&<>
 <p>{states[g.stage??""]||"Two approvals required"} · {money(g.amount,g.currency)}</p>
 <p>Clearance does not reserve funds. {kind==="dropship"?"Automatic payment may proceed after clearance.":"Complete the original purchase separately after clearance."}</p>
 {action&&<Form action={submit.bind(null,action,input)} submit={action==="request"?"Request two-level review":action==="first"?"Approve first review":"Give final clearance"}><label><input required type="checkbox"/> I checked the amount and terms.</label></Form>}
 </>}
 {g.stage&&(g.owner||g.reviewer&&g.stage==="review")&&<details><summary className="cursor-pointer">Decline or revoke</summary><Form action={submit.bind(null,"decline",input)} submit="Confirm decision"><input name="note" required maxLength={500} placeholder="Reason" aria-label="Decision reason" className={style}/></Form></details>}
 </section>;
}