import {getViewer} from "@/lib/viewer";
async function client(){return (await getViewer()).supabase}
import {ReviewForm} from "./review-form";
import {revalidatePath} from "next/cache";

type Parcel={seq:number;carrier:string;tracking:string;service:string;status:string;sandbox:boolean;delivered:string|null;events:{status:string;at:string}[]};
type State={manager:boolean;owner:boolean;ready:boolean;issue:string|null;sku:string|null;name:string;version:string;units:number;seq:number;code:string|null;status:string;country:string;parcels:Parcel[]|null;delivered:boolean;received:string|null;order:string};
type Rpc=(fn:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:{message:string}|null}>;
const field="mt-1 block min-w-0 w-full rounded border border-slate-400 bg-white p-2 text-slate-900";
const date=(iso:string)=>new Date(iso).toISOString().slice(0,16).replace("T"," ")+" UTC";
const label=(s:string)=>s.replaceAll("_"," ");
export async function Shipping({project}:{project:string}){
 const db=await client();
 const rpc=db.rpc.bind(db) as unknown as Rpc;
 const {data,error}=await rpc("brand_shipping",{p_project:project});
 if(error||!data)return <p role="alert">Shipping unavailable. Refresh to try again.</p>;
 const s=data as State;
 const setup=await rpc("brand_setup",{p_project:project});
 const w=setup.data as null|{company:string;account:string|null;application:string|null;code:string;warehouse:string;routing:string|null;work_email:boolean;variant:boolean;skus:{sku:string;name:string;weight:number}[]|null;services:{id:string;name:string;code:string;mode:string}[]|null};
 const warehouse=w?.warehouse;
 async function configure(action:string,form:FormData){
  "use server";
  if(!["apply","sku"].includes(action))return "Refresh the project.";
  const sb=await client();
  const call=sb.rpc.bind(sb) as unknown as Rpc;
  const result=await call("brand_setup",{p_project:project,p_action:action,p_input:{...Object.fromEntries(form.entries()),warehouse}});
  if(result.error){
   if(result.error.message.includes("COMPANY_REVIEW"))return "Ask your account manager to verify which company owns this work email.";
   if(result.error.message.includes("TOO_MANY_APPLICATIONS"))return "An application was already received. Please contact support.";
   return "Unable to save. Verify the details and refresh to check for an existing submission.";
  }
  if(action==="preview")return "Preview · "+(result.data as {preview:string}).preview;
  revalidatePath("/brand");
  return "";
 }
 const goods=<>{["battery","liquid"].map(k=><label key={k}>Contains {k==="battery"?"batteries":"liquids"}?<select required name={k} className={field} defaultValue=""><option value="" disabled>Choose</option><option value="no">No</option><option value="yes">Yes</option></select></label>)}</>;
 const {seq,version,order}=s;
 async function submit(action:string,form:FormData){
  "use server";
  if(!["book","receive"].includes(action))return "Refresh the project.";
  const sb=await client();
  const call=sb.rpc.bind(sb) as unknown as Rpc;
  const ship=Object.fromEntries(["name","phone","line1","line2","city","region","postcode","country"].map(key=>[key,String(form.get(key)??"").trim()]));
  const result=await call("brand_shipping",{p_project:project,p_action:action,p_input:{seq,version,order,ship,confirm:form.get("confirm")}});
  if(result.error){
   if(/^INVALID_(PHONE|NAME|ADDRESS|CITY|REGION|POSTCODE|COUNTRY):/.test(result.error.message))return result.error.message.split(":").slice(1).join(":").trim();
   return "Unable to save. Refresh to check the order and contact your project team if needed.";
  }
  revalidatePath("/brand");
  return "";
 }
 return <div className="grid min-w-0 gap-4 text-sm text-slate-800 [overflow-wrap:anywhere]">
  <section className="rounded-lg border border-blue-200 bg-blue-50 p-4">
   <h3 className="font-bold text-blue-950">{s.received?"Receipt confirmed":s.delivered?"Carrier delivery recorded":s.code?"Warehouse order "+s.code:s.issue?"Booking pending":"Ready to book"}</h3>
   {s.code?<p className="mt-1 capitalize">{label(s.status)} · {s.country} · {s.units} units</p>:<p>{s.issue}</p>}
   {s.sku&&<p>{s.sku} · {s.name}</p>}
   {s.received&&<p>Customer confirmed receipt on {date(s.received)}</p>}
  </section>
  {s.code&&!s.ready&&!s.delivered&&<p role="alert" className="rounded bg-amber-50 p-3">Factory clearance is no longer active. Contact the warehouse immediately. A hold does not cancel an existing booking.</p>}
  {s.status==="cancelled"?<p>Contact your project team to arrange a replacement.</p>:s.code&&!s.parcels?.length&&<p>Tracking will appear when the warehouse issues a carrier label.</p>}
  {s.parcels?.map(p=><article className="grid gap-2 rounded-lg border border-slate-200 p-4" key={p.seq}>
   <h3 className="font-bold">Parcel {p.seq} · <span className="capitalize">{label(p.status)}</span>{p.sandbox?" · Test shipment":""}</h3>
   <p>{p.carrier} · {p.service}</p>
   <p>Tracking number <strong className="select-all">{p.tracking}</strong></p>
   {p.delivered&&<p>Delivered {date(p.delivered)}</p>}
   <ol className="divide-y divide-slate-100">{p.events.map((event,i)=><li className="flex flex-wrap justify-between gap-2 py-2" key={i}><span className="capitalize">{label(event.status)}</span><time dateTime={event.at}>{date(event.at)}</time></li>)}</ol>
  </article>)}
{!s.code&&(!w?<p role="alert">Warehouse setup unavailable. Refresh to try again.</p>:
   <section className="grid gap-3 rounded-lg border border-blue-200 bg-white p-4">
    <h3 className="font-bold text-blue-950">Warehouse setup · {w.company}</h3>
    <dl className="grid gap-2 sm:grid-cols-3">
     <div><dt>Warehouse account</dt><dd className="font-semibold capitalize">{label(w.account??w.application??"Not applied")}</dd></div>
     <div><dt>Project SKU</dt><dd className="font-semibold">{s.sku??"Awaiting mapping"}</dd></div>
     <div><dt>Automatic routing · {w.warehouse}</dt><dd className="font-semibold capitalize">{label(w.routing??"Awaiting setup")}</dd></div>
    </dl>
    {!w.account&&w.application&&<p>Application {w.code} · {label(w.application)}</p>}
    {!s.owner&&<p>The company owner manages setup.</p>}
    {s.owner&&!w.account&&(!w.application||w.application==="declined")&&(w.work_email?
     <details><summary className="cursor-pointer font-semibold text-blue-900">Apply for warehouse access</summary>
      <ReviewForm submit={configure.bind(null,"apply")} label="Send application">
       <p>We use your verified work email. Warehouse staff will review your documents, goods and service terms.</p>
       <label>Contact name<input name="contact" className={field} maxLength={120} required/></label>
       <label>Phone with country code<input name="phone" className={field} type="tel" required maxLength={40}/></label>
       <label>Company country code<input name="country" className={field} required pattern="[A-Za-z]{2}"/></label>
       <label>Products to store<textarea name="product" className={field} maxLength={500} required/></label>
       <label>Monthly orders<select name="band" required className={field} defaultValue=""><option value="" disabled>Choose volume</option><option value="under_100">Under 100</option><option value="100_500">100–500</option><option value="500_2000">500–2,000</option><option value="over_2000">Over 2,000</option></select></label>
       {goods}
       <label><input type="checkbox" name="confirm" value="yes" required/> I confirm the details for {w.company}.</label>
      </ReviewForm>
     </details>:<p>Warehouse applications require a verified company email. Contact your project team to update your account.</p>)}
    {w.account==="active"&&s.owner&&<>
     {w.skus?.length?<details><summary className="cursor-pointer font-semibold">Available products ({w.skus.length})</summary>{w.skus.map(k=><p key={k.sku}>{k.sku} · {k.name} · {k.weight} g</p>)}</details>:null}
     {!w.variant&&!s.sku&&<details><summary className="cursor-pointer font-semibold text-blue-900">Register a warehouse product</summary>
      <ReviewForm submit={configure.bind(null,"sku")} label="Register product">
       <label>Unique SKU<input className={field} name="sku" required maxLength={64}/></label>
       <label>Product name<input className={field} name="product" required maxLength={120}/></label>
       <label>Unit weight in grams<input className={field} name="weight" required min={1} max={1000000} type="number"/></label>
       {goods}
       <label><input type="checkbox" name="confirm" value="yes" required/> I confirm the weight and declarations. HQ will verify the project match.</label>
      </ReviewForm>
     </details>}
    </>}
   </section>)}
  {!s.code&&!s.issue&&w?.routing!=="active"&&<p>Carrier rules must be approved before you can submit a warehouse booking here.</p>}
  {!s.code&&!s.issue&&w?.routing==="active"&&(s.owner?
   <ReviewForm submit={submit.bind(null,"book")} label="Submit warehouse booking">
    <h3 className="font-bold">Ship all {s.units} units to one address</h3>
    <div className="grid gap-3 sm:grid-cols-2">
     {Object.entries({name:"Recipient",phone:"Phone with country code",line1:"Street address",line2:"Apartment or suite (optional)",city:"City",region:"State or region (optional)",postcode:"Postal code (if applicable)",country:"Country code (two letters)"}).map(([key,name])=>
      <label key={key}>{name}<input className={field} name={key} required={!["line2","region","postcode"].includes(key)} maxLength={key==="country"?2:200} pattern={key==="country"?"[A-Za-z]{2}":undefined}/></label>)}
    </div>
    <p>The warehouse checks stock, packing and customs before assigning a carrier. No payment is taken here.</p>
    <label><input type="checkbox" name="confirm" value="yes" required/> I confirm the address and authorize fulfilment of all {s.units} units.</label>
   </ReviewForm>:<p>Only the company owner can submit the booking.</p>)}
  {s.delivered&&!s.received&&(s.owner?
   <ReviewForm submit={submit.bind(null,"receive")} label="Confirm receipt">
    <label><input type="checkbox" required name="confirm" value="yes"/> I have received all parcels for order {s.code}.</label>
    <p>If anything is missing, contact your project team before confirming.</p>
   </ReviewForm>:<p>Only the company owner can confirm receipt.</p>)}
 </div>
}
