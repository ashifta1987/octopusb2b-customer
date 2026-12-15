"use client";
import styles from "./price-checker.module.css";
import { useRef, useState, type FormEvent } from "react";

const names=new Intl.DisplayNames(["en"],{type:"region"});
const countries="AW AF AO AI AX AL AD AE AR AM AS AQ TF AG AU AT AZ BI BE BJ BQ BF BD BG BH BS BA BL BY BZ BM BO BR BB BN BT BV BW CF CA CC CH CL CN CI CM CD CG CK CO KM CV CR CU CW CX KY CY CZ DE DJ DM DK DO DZ EC EG ER EH ES EE ET FI FJ FK FR FO FM GA GB GE GG GH GI GN GP GM GW GQ GR GD GL GT GF GU GY HK HM HN HR HT HU ID IM IN IO IE IR IQ IS IL IT JM JE JO JP KZ KE KG KH KI KN KR KW LA LB LR LY LC LI LK LS LT LU LV MO MF MA MC MD MG MV MX MH MK ML MT MM ME MN MP MZ MR MS MQ MU MW MY YT NA NC NE NF NG NI NU NL NO NP NR NZ OM PK PA PN PE PH PW PG PL PR KP PT PY PS PF QA RE RO RU RW SA SD SN SG GS SH SJ SB SL SV SM SO PM RS SS ST SR SK SI SE SZ SX SC SY TC TD TG TH TJ TK TM TL TO TT TN TR TV TW TZ UG UA UM UY US UZ VA VC VE VG VI VN VU WF WS YE ZA ZM ZW".split(" ").map(code=>({code,name:names.of(code)??code}))
  .sort((a,b)=>a.name.localeCompare(b.name,"en"));
type Rate={serviceName:string;serviceCode:string;currency:string;priceMinor:number;daysMin?:number|null;daysMax?:number|null;source:string;carrier?:string;cnyMinor?:number;fxDate?:string};
const staff=false;
const goods=["General","With battery","Liquid / cosmetics","Clothing","Special goods"];
const money=(n:number,c:string)=>new Intl.NumberFormat("en-US",{style:"currency",currency:c}).format(n/100);
const transit=(r:Rate)=>r.daysMin==null?"Transit time unavailable":r.daysMin+(r.daysMax && r.daysMax!==r.daysMin?"–"+r.daysMax:"")+" days";
const kg=(n:number)=>Number(n.toFixed(3)).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:3})+" kg";
const S=styles;
export type SavedParcel = { title:string; country:string; grams:number; box:number[]; kind:number };
export function FreightCalculator({initial}:{initial?:SavedParcel}){
  const active=useRef<AbortController|null>(null);
  const [rows,setRows]=useState<Rate[]>([]);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [goodsType,choose]=useState(initial?.kind ?? 0);
  const [fast,sort]=useState(false);
  const [cny,setCurrency]=useState(false);
  const [all,showAll]=useState(false);
  const [open,expand]=useState(-1);
  const [focus,detail]=useState<Rate|null>(null);
  const [markup,setMarkup]=useState<number|null>(null);
  const [compact,collapse]=useState(false);
  const [dest,setDest]=useState(countries.find(c=>c.code===initial?.country)?.code ?? "");
  const [post,setPost]=useState("");
  const [weight,setWeight]=useState((initial?.grams ?? 0)/1000);
  const [box,setBox]=useState(initial?.box ?? [0,0,0]);
  const [value,setValue]=useState(0);
  const [savedAt,stamp]=useState("");
  const volume=box.reduce((a,b)=>a*b,1)/5000;
  const dims=box.join(" × ")+" cm";
  const where=dest?[names.of(dest),post].filter(Boolean).join(" · "):"";
  const parcel=[where,kg(weight),dims,goods[goodsType]].join(" · ");
  const needPost=["AU","MY","AR","PH"].includes(dest)&&!post.trim();
  const supported=goodsType!==4;
  function clear(){
    active.current?.abort();active.current=null;setRows([]);setMessage("");setBusy(false);
    expand(-1);detail(null);showAll(false);collapse(false);
  }
  async function check(e:FormEvent<HTMLFormElement>){
    e.preventDefault();clear();
    if(!supported){setMessage("Special goods need a shipping review. Include the material and parcel details in your request.");return}
    if(needPost){setMessage("This destination has multiple delivery zones. Add a postcode to check the price.");return}
    const data=new FormData(e.currentTarget);
    const country=String(data.get("country"));
    const body={country,weightG:Math.round(weight*1000),postcode:post.trim(),
      lengthCm:box[0],widthCm:box[1],heightCm:box[2],
      battery:goodsType===1,liquid:goodsType===2,...(staff?{warehouse:"FS-01"}:{})};
    const ctl=new AbortController();active.current=ctl;setBusy(true);
    try{
      const response=await fetch(staff?"/api/logistics/quotes":"/api/shipping-trial",{
        method:"POST",headers:{"Content-Type":"application/json"},signal:ctl.signal,body:JSON.stringify(body)
      });
      if(!response.ok) throw Error(response.status===403?(staff?"Staff access and two-factor sign-in required.":"Verify your company before requesting live prices."):
        response.status===429?"Too many checks. Try again in a minute.":response.status===400?"Check your parcel details and postcode.":"Live pricing is unavailable. Please retry.");
      const result=await response.json();
      if(!Array.isArray(result.options)) throw Error("Sign in again to check rates.");
      if(active.current!==ctl)return;
      const items:Rate[]=result.options.filter((o:Rate)=>o.priceMinor>0 && (staff || o.source==="live"));
      if(!items.length){
        setMessage(result.notes?.some((n:string)=>n.includes("unavailable"))?"Live pricing unavailable. Try again shortly.":"No service matched "+where+". Check the postcode, weight and contents or request a manual review.");
        return;
      }
      setRows(items);setMarkup(result.markupPct??null);collapse(true);
      stamp(new Date().toLocaleString("en-GB",{timeZone:"UTC"})+" UTC");expand(0);
      if(!items.every(o=>o.cnyMinor))setCurrency(false);
    }catch(err){
      if(active.current===ctl)setMessage(err instanceof Error && !(err instanceof TypeError)?err.message:"Live pricing unavailable. Try again.");
    }finally{if(active.current===ctl)setBusy(false);}
  }
  const times=rows.map(r=>r.daysMax??r.daysMin??Infinity);
  const shortest=Math.min(...times);
  const least=Math.min(...rows.map(r=>r.priceMinor));
  const ordered=[...rows].sort((a,b)=>a.currency.localeCompare(b.currency)||(fast?((a.daysMax??a.daysMin??Infinity)-(b.daysMax??b.daysMin??Infinity)):0)||a.priceMinor-b.priceMinor);
  const price=(r:Rate)=>cny&&r.cnyMinor?money(r.cnyMinor,"CNY"):money(r.priceMinor,r.currency);
  const other=(r:Rate)=>r.cnyMinor?"≈ "+(cny?money(r.priceMinor,"USD"):money(r.cnyMinor,"CNY")):"";
  const speed=(r:Rate)=>shortest!==Infinity && (r.daysMax??r.daysMin)===shortest;
  const request="/support/new?topic=shipping-check&parcel="+encodeURIComponent([names.of(dest||"CN"),kg(weight),dims,goods[goodsType],focus?.serviceName,focus?.serviceCode,focus?price(focus):""].filter(Boolean).join(" · "));
  const summary=<div className={S.dims}>{[["Actual",kg(weight)],["Volumetric*",kg(volume)],["Reference*",kg(Math.max(weight,volume))]].map(([title,n])=><div key={title}><small>{title}</small><b>{n}</b></div>)}</div>;
  const note=<p>* Reference only, using {dims} ÷ 5,000. Service-specific rounding and final billed weight may differ.</p>;
  if(focus){
    const quote=[focus.serviceName,focus.serviceCode,parcel,savedAt,value>0?"Declared value "+money(Math.round(value*100),"CNY"):"","Shipping estimate "+price(focus),other(focus),transit(focus),"Subject to reweighing, duties and any remote area fees. No booking or payment."].join("\n");
    return <section className={S.pc}>
      <button className={S.link} onClick={()=>detail(null)}>← Back to results</button>
      <h2>{focus.serviceName}</h2><p>Foshan → {where} · {transit(focus)}</p>
      <div className={S.layout} style={{display:"flex",flexWrap:"wrap"}}>
        <div className={S.stack} style={{flex:"3 1 420px"}}>
          <div className={S.panel}><h3>Parcel weight</h3>{summary}{note}</div>
          <div className={S.panel}><h3>Price breakdown</h3>
            <p>Octopus Logistics · {savedAt}</p>
            <div className={S.line}><span>Shipping including service fees</span><b>{price(focus)}</b></div>
            <div className={S.line}><span>Insurance</span><span>Not included</span></div>
            <div className={S.line}><span>Remote-area fees and duties</span><span>Subject to confirmation</span></div>
            <div className={S.line}><b>Estimated freight</b><b>{price(focus)} {other(focus)}</b></div>
          </div>
          <div className={S.panel}><h3>Service conditions</h3><p>{parcel}</p><p>Availability and final cost depend on the packed dimensions, destination and goods inspection. No payment has been taken.</p></div>
        </div>
        <div className={S.stack} style={{flex:"1 1 210px"}}>
          <div className={S.total+" "+S.stack}><b>Shipping estimate</b><strong>{price(focus)}</strong><small>{other(focus)}</small>
            <a href={request}>Request shipment</a>
            <button onClick={()=>{const url=URL.createObjectURL(new Blob([quote],{type:"text/plain"}));const a=document.createElement("a");a.href=url;a.download="Octopus-shipping-estimate.txt";a.click();setTimeout(()=>URL.revokeObjectURL(url),10000)}}>Save quote</button>
          </div>
          <div className={S.panel}><h3>Quote details</h3><div className={S.line}>Service <b>{focus.serviceCode}</b></div>
            {focus.fxDate&&<div className={S.line}>FX date <b>{focus.fxDate}</b></div>}
            {value>0&&<div className={S.line}>Declared value <b>{money(Math.round(value*100),"CNY")}</b></div>}
            <p>Indicative price. Check again before booking.</p>
          </div>
        </div>
      </div>
    </section>
  }
  return <section id="shipping-calculator" className={S.pc}>
    <h2>{staff?"Rate comparison — cost and margin":"Global Price Checker"}</h2>
    {initial && <p><strong>{initial.title}</strong> · One piece. Check the packed measurements before requesting rates. <a href="/shipments#shipping-calculator">Clear product</a></p>}
    <p>Foshan warehouse · One parcel · Live rates may be cached for 5 minutes.</p>
    <div className={S.layout}>
      {compact&&<div className={S.summary}><div><b>{where}</b><p>{kg(weight)} · {dims} · {goods[goodsType]}</p></div><button className={S.link} onClick={()=>collapse(false)}>Edit</button></div>}
      <form className={[S.panel,S.form,compact?S.collapsed:""].join(" ")} onSubmit={check} onChange={clear}>
        <h3>Shipment</h3>
        <label>Destination<select required name="country" value={dest} onChange={e=>{
          const form=e.currentTarget.form;setDest(e.target.value);
          if(post && dest){setPost("");return}
          if(form && form.matches(":valid") && !["AU","MY","AR","PH"].includes(e.target.value))setTimeout(()=>form.requestSubmit(),0);
        }}><option value="">Select destination</option>{countries.map(c=><option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}</select></label>
        <label>Postcode<input value={post} placeholder={needPost?"Enter postcode":"If applicable"} maxLength={20} onChange={e=>setPost(e.target.value)}/></label>
        <fieldset><legend>Goods type</legend><div className={S.chips}>{goods.map((g,i)=><button key={g} type="button" disabled={!!initial?.kind && i!==initial.kind} aria-pressed={goodsType===i} onClick={()=>{clear();choose(i)}}>{g}</button>)}</div></fieldset>
        {goodsType===3&&<p>Clothing uses the general cargo rate.</p>}
        <div className={S.grid}>
          <label>Actual weight (kg)<input required type="number" step="0.001" min="0.001" max="30" defaultValue={weight||""} placeholder="1.20" onChange={e=>setWeight(Number(e.target.value))}/></label>
          <label>Declared value (¥)<input type="number" min="0" max="99999999" step="0.01" defaultValue={value||""} placeholder="Optional" onChange={e=>setValue(Number(e.target.value))}/></label>
        </div>
        <fieldset><legend>Dimensions (cm)</legend><div className={S.dims}>{["Length","Width","Height"].map((n,i)=><input required key={n} aria-label={n+" (cm)"} type="number" defaultValue={box[i]||""} placeholder={n} min="1" max="300" step="1" onChange={e=>setBox(box.map((v,j)=>i===j?Number(e.target.value):v))}/>)}</div></fieldset>
        {volume>0&&<p>Volumetric estimate {kg(volume)} (÷5,000). {weight>0&&(weight>=volume?"Actual weight is higher or equal.":"Volumetric weight is higher.")}</p>}
        {box.some(n=>n>100)&&<div className={S.warn}>Large parcel · Confirm size limits and oversize charges before booking.</div>}
        {value>0&&<p>Insurance requires confirmation. The declared value is recorded in the estimate only.</p>}
        <button type="submit" disabled={busy} className={S.primary}>{busy?"Checking services…":"Check prices"}</button>
      </form>
      <div className={S.stack} aria-live="polite">
        {rows.length===0?<div className={S.panel+" "+S.stack}>
          <h3>{busy?"Checking prices…":message?"Rate unavailable":needPost?"Postcode needed":"Compare shipping services"}</h3>
          <p>{message||(needPost?"Enter the delivery postcode to check available services.":"Enter the packed weight and dimensions to compare delivery times and prices from Foshan.")}</p>
          {message&&!staff&&<a href={request}>Request a shipping review</a>}
          {!message&&!busy&&volume>0&&<>{summary}{note}</>}
        </div>:<>
          <div className={S.banner}>{where} · Reference weight {kg(Math.max(weight,volume))} · {weight>=volume?"Actual":"Volumetric"}</div>
          {note}
          <div className={S.toolbar}>
            <b>{rows.length} {rows.length===1?"service":"services"} available</b>
            <div className={S.actions}>
              <button aria-pressed={!fast} onClick={()=>{sort(false);expand(0)}}>Cheapest</button>
              <button aria-pressed={fast} onClick={()=>{sort(true);expand(0)}}>Fastest</button>
              {!staff&&rows.every(r=>r.cnyMinor)&&<div className={S.dark}><button aria-pressed={cny} onClick={()=>setCurrency(true)}>CNY</button><button aria-pressed={!cny} onClick={()=>setCurrency(false)}>USD</button></div>}
            </div>
          </div>
          {staff?<><div className={S.stats}>{[["Origin","FS-01"],["Services",rows.length],["Carriers",new Set(rows.map(r=>r.carrier)).size],["HQ markup",markup==null?"—":markup+"%"]].map(([k,v])=><div key={k}><small>{k}</small><b>{v}</b></div>)}</div>
            <div className={S.table}><table><thead><tr>{["Carrier","Service","Transit","Cost","Sell","Margin","Status"].map(h=><th key={h}>{h}</th>)}</tr></thead>
              <tbody>{ordered.map((r,i)=>{
                const sell=markup==null?null:Math.round(r.priceMinor*(100+markup)/100);
                return <tr key={i}><td>{r.carrier}</td><td><b>{r.serviceCode}</b><p>{r.serviceName}</p></td><td>{transit(r)}</td><td>{price(r)}</td><td>{sell==null?"—":money(sell,r.currency)}</td><td>{sell==null?"—":money(sell-r.priceMinor,r.currency)}</td><td>{r.source==="live"?"Live":"Rate card"}{speed(r)&&<span className={S.fast}>Fastest</span>}</td></tr>
              })}</tbody></table></div>
            <p>Gross margin before other expenses. Prices are grouped by currency. Review and publish rate cards through the existing controls below.</p></>:<>
            {ordered.slice(0,all?undefined:5).map((r,i)=><article key={r.serviceCode+i} className={S.card} data-open={open===i}>
              <div className={S.main}>
                <div><h3>{r.serviceName}{r.priceMinor===least&&<span className={S.badge}>Cheapest</span>}{speed(r)&&<span className={S.fast}>Fastest</span>}</h3><p>{transit(r)} · {r.serviceCode}</p></div>
                <div className={S.price}><strong>{price(r)}</strong><small>{other(r)}</small></div>
                <button aria-expanded={open===i} onClick={()=>expand(open===i?-1:i)}>{open===i?"Hide":"Breakdown"}</button>
              </div>
              {open===i&&<div className={S.info}>
                <div className={S.line}><span>Freight including service fees</span><b>{price(r)}</b></div>
                <div className={S.line}><b>Shipping estimate</b><b>{price(r)}</b></div>
                <p>Insurance excluded. Duties and remote-area charges require confirmation.</p>
                <button className={S.link} onClick={()=>detail(r)}>View full quote →</button>
              </div>}
            </article>)}
            {rows.length>5&&<button onClick={()=>showAll(!all)}>{all?"Show fewer":"Show all "+rows.length+" services"}</button>}
          </>}
        </>}
      </div>
    </div>
  </section>
}
