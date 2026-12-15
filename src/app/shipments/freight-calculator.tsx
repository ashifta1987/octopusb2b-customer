"use client";
import { useRef, useState, type FormEvent } from "react";

const names=new Intl.DisplayNames(["en"],{type:"region"});
const countries="AW AF AO AI AX AL AD AE AR AM AS AQ TF AG AU AT AZ BI BE BJ BQ BF BD BG BH BS BA BL BY BZ BM BO BR BB BN BT BV BW CF CA CC CH CL CN CI CM CD CG CK CO KM CV CR CU CW CX KY CY CZ DE DJ DM DK DO DZ EC EG ER EH ES EE ET FI FJ FK FR FO FM GA GB GE GG GH GI GN GP GM GW GQ GR GD GL GT GF GU GY HK HM HN HR HT HU ID IM IN IO IE IR IQ IS IL IT JM JE JO JP KZ KE KG KH KI KN KR KW LA LB LR LY LC LI LK LS LT LU LV MO MF MA MC MD MG MV MX MH MK ML MT MM ME MN MP MZ MR MS MQ MU MW MY YT NA NC NE NF NG NI NU NL NO NP NR NZ OM PK PA PN PE PH PW PG PL PR KP PT PY PS PF QA RE RO RU RW SA SD SN SG GS SH SJ SB SL SV SM SO PM RS SS ST SR SK SI SE SZ SX SC SY TC TD TG TH TJ TK TM TL TO TT TN TR TV TW TZ UG UA UM UY US UZ VA VC VE VG VI VN VU WF WS YE ZA ZM ZW".split(" ").map(code=>({code,name:names.of(code)??code}))
  .sort((a,b)=>a.name.localeCompare(b.name,"en"));
type Rate={serviceName:string;serviceCode:string;currency:string;priceMinor:number;daysMin?:number|null;daysMax?:number|null;source:string};
const staff=false;
const input="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
export function FreightCalculator(){
  const active=useRef<AbortController|null>(null);
  const [rows,setRows]=useState<Rate[]>([]);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  function clear(){
    active.current?.abort();active.current=null;setRows([]);setMessage("");setBusy(false);
  }
  async function check(e:FormEvent<HTMLFormElement>){
    e.preventDefault();clear();
    const data=new FormData(e.currentTarget);
    const country=String(data.get("country")), kg=Number(data.get("kg"));
    const body={country,weightG:Math.round(kg*1000),postcode:String(data.get("postcode")??"").trim(),
      lengthCm:Number(data.get("length")),widthCm:Number(data.get("width")),heightCm:Number(data.get("height")),
      battery:data.get("goods")==="battery",liquid:data.get("goods")==="liquid",...(staff?{warehouse:"FS-01"}:{})};
    const ctl=new AbortController();active.current=ctl;setBusy(true);
    try{
      const response=await fetch(staff?"/api/logistics/quotes":"/api/shipping-trial",{
        method:"POST",headers:{"Content-Type":"application/json"},signal:ctl.signal,body:JSON.stringify(body)
      });
      if(!response.ok) throw Error(response.status===403?(staff?"Staff access and two-factor sign-in required.":"Verify your company before requesting live prices."):
        response.status===429?"Too many checks. Try again in a minute.":response.status===400?"Check your parcel details and postcode.":"YunExpress is unavailable. Please retry.");
      const result=await response.json();
      if(!Array.isArray(result.options)) throw Error("Sign in again to check rates.");
      if(active.current!==ctl)return;
      const items:Rate[]=result.options.filter((o:Rate & {carrier?:string})=>o.source==="live"&&(!staff||o.carrier?.toLowerCase()==="yunexpress")&&o.priceMinor>0);
      items.sort((a,b)=>a.currency.localeCompare(b.currency)||a.priceMinor-b.priceMinor);
      setRows(items);
      setMessage(items.length?names.of(country)+" · "+kg+" kg · "+(staff?"Carrier cost":"Shipping estimate"):
        result.notes?.some((n:string)=>n.includes("unavailable"))?"YunExpress is unavailable. Retry shortly.":"No eligible live YunExpress service for this parcel. Check the destination, postcode and contents.");
    }catch(err){
      if(active.current===ctl)setMessage(err instanceof Error && !(err instanceof TypeError)?err.message:"Live pricing unavailable. Try again.");
    }finally{if(active.current===ctl)setBusy(false);}
  }
  return <section id="shipping-calculator" className="my-4 rounded-xl border border-slate-200 bg-white p-4 text-slate-900">
    <h2 className="text-base font-bold text-blue-950">Shipping price calculator</h2>
    <p className="mb-4 mt-1 text-xs text-slate-600">YunExpress · From Foshan, China · One packed parcel</p>
    <form onSubmit={check} onChange={clear} className="grid grid-cols-2 gap-3 text-xs font-medium lg:grid-cols-4">
      <label className="col-span-2">Destination
        <select className={input} required name="country" defaultValue="" onChange={e=>{
          const form=e.currentTarget.form;
          if(form?.matches(":valid")) queueMicrotask(()=>form.requestSubmit());
        }}>
          <option value="">Select country or territory</option>
          {countries.map(c=><option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}
        </select>
      </label>
      <label>Postcode<input className={input} name="postcode" maxLength={20} placeholder="If applicable"/></label>
      <label>Contents<select className={input} name="goods"><option value="general">General goods</option><option value="battery">With battery</option><option value="liquid">Liquid / cosmetics</option></select></label>
      <label>Weight (kg)<input required className={input} type="number" name="kg" min="0.001" max="30" step="0.001" placeholder="0.500"/></label>
      {["Length","Width","Height"].map(label=><label key={label}>{label} (cm)<input className={input} required name={label.toLowerCase()} type="number" min="1" max="300" step="1" placeholder="cm"/></label>)}
      <button className="col-span-2 rounded-lg bg-blue-900 px-4 py-2 font-semibold text-white disabled:opacity-60 lg:col-span-1" disabled={busy}>{busy?"Checking…":"Check live rates"}</button>
    </form>
    <div aria-live="polite">
      {message&&<p className="mt-3 text-sm font-semibold">{message}</p>}
      {rows.map((r,i)=><div key={r.serviceCode+i} className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm">
        <div><b>{r.serviceName}</b><div className="text-xs">{r.serviceCode} · {r.daysMin!=null?r.daysMin+(r.daysMax&&r.daysMax!==r.daysMin?"–"+r.daysMax:"")+" days":"Transit time unavailable"}</div></div>
        <strong>{r.currency} {(r.priceMinor/100).toFixed(2)}</strong>
      </div>)}
    </div>
    <p className="mt-3 text-xs text-slate-600">Eligible services only. Rates may be cached for 5 minutes. Duties and final billed weight can change the total. Checking a price does not book a shipment.</p>
  </section>;
}
