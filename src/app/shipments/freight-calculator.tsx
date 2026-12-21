"use client";
import { guides,postalMarkets } from "@/components/destination-guide";
import { ImportPanel } from "@/components/import-panel";
import { emptyDeclaration, declaration, blocked, summary as importSummary, reasons, type Rule } from "@/components/import-cost";
import {GlobalRates} from "@/components/global-rates";
import {optionalPostal} from "@/lib/address-policy";
import {AreaFields} from "@/components/PlaceInput";
import {PostalPreview} from "@/components/PostalLookup";
import { PostalInput } from "@/components/PostalInput";
import { formatPostal, lastDestination, matchPostal, postalChoice, rememberPostal } from "@/lib/postal-memory";
import { shipmentHref } from "@/lib/shipment-request";
import { CountryPicker } from "@/components/country";
import { destinations, referenceWeight, needsPostcode, validPostcode } from "@/lib/shipping-parcel";
import styles from "./price-checker.module.css";
import { useEffect, useRef, useState, type FormEvent } from "react";

const names=new Intl.DisplayNames(["en"],{type:"region"});
const countries=destinations.map(code=>[code,names.of(code)??code] as const)
  .sort((a,b)=>a[1].localeCompare(b[1],"en"));
type Rate={importRule?:Rule;dutyTerms?:string|null;serviceName:string;serviceCode:string;currency:string;priceMinor:number;daysMin?:number|null;daysMax?:number|null;source:string;carrier?:string;cnyMinor?:number;fxDate?:string};
const staff=false;
const goods=["General","With battery","Cosmetics","Clothing","Special goods"];
const money=(n:number,c:string)=>new Intl.NumberFormat("en-US",{style:"currency",currency:c}).format(n/100);
const transit=(r:Rate)=>r.daysMin==null?"Transit time unavailable":r.daysMin+(r.daysMax && r.daysMax!==r.daysMin?"–"+r.daysMax:"")+" days";
const kg=(n:number)=>Number(n.toFixed(3)).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:3})+" kg";
const S=styles;
export function FreightCalculator({scope=""}:{scope?:string}){
  const shipmentForm = useRef<HTMLFormElement>(null);
  const active=useRef<AbortController|null>(null);
  const [rawRows,setRows]=useState<Rate[]>([]);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [goodsType,choose]=useState(0);
  const [fast,sort]=useState(false);
  const [cny,setCurrency]=useState(false);
  const [all,showAll]=useState(false);
  const [open,expand]=useState(-1);
  const [focus,detail]=useState<Rate|null>(null);
  const [markup,setMarkup]=useState<number|null>(null);
  const [compact,collapse]=useState(false);
  const [dest,setDest]=useState("");
  const [post,setPost]=useState("");
  useEffect(()=>{
    const id=requestAnimationFrame(()=>{
      const country=lastDestination(scope,destinations);
      if(country){setDest(country);setPost(optionalPostal(country)?"":postalChoice(scope,country,""))}
    });
    return ()=>cancelAnimationFrame(id);
  },[scope]);
  const [weightInput,setWeight]=useState("");
  const weight = Number(weightInput);
  const [box,setBox]=useState([0,0,0]);
  const [value,setValue]=useState(0);
  const [draft,update]=useState(emptyDeclaration);
  const plan=declaration(dest,draft);
  const rows=plan.error?[]:rawRows.filter(r=>!blocked(plan,r));
  const customsMessage=plan.error||(rawRows.length&&!rows.length?reasons(plan,rawRows):"");
  const [savedAt,stamp]=useState("");
  const weights=referenceWeight(Math.round(weight*1000),box);
  const volume=(weights?.volumeG ?? 0)/1000;
  const dims=box.join(" × ")+" cm";
  const [area,setArea]=useState({city:"",region:""});
  const where=dest?[names.of(dest),area.city,area.region!==area.city?area.region:"",post].filter(Boolean).join(" · "):"";
  const parcel=[where,kg(weight),dims,goods[goodsType]].join(" · ");
  const needPost=needsPostcode(dest)&&!post.trim();
  const supported=goodsType!==4;
  function clear(){
    active.current?.abort();active.current=null;setRows([]);setMessage("");setBusy(false);
    expand(-1);detail(null);showAll(false);collapse(false);
  }
  async function check(e:FormEvent<HTMLFormElement>){
    e.preventDefault();clear();
    if(plan.error){setMessage(plan.error);return}
    if(!supported){setMessage("Special goods need a shipping review. Include the material and parcel details in your request.");return}
    if(needPost){setMessage("This destination has multiple delivery zones. Add a postcode to check the price.");return}
    const postcode=formatPostal(dest,post);
    if(!weights || !validPostcode(dest,postcode)){setMessage("Check the packed dimensions, weight and postcode.");return}
    if(postcode)rememberPostal(scope,dest,postcode);
    setPost(postcode);
    const data=new FormData(e.currentTarget);
    const country=String(data.get("country"));
    const body={mode:"air",country,weightG:Math.round(weight*1000),postcode,
      lengthCm:Math.ceil(box[0]),widthCm:Math.ceil(box[1]),heightCm:Math.ceil(box[2]),
      battery:goodsType===1,liquid:goodsType===2,...(staff?{warehouse:"FS-01"}:{})};
    const ctl=new AbortController();active.current=ctl;setBusy(true);
    try{
      const response=await fetch(staff?"/api/logistics/quotes":"/api/shipping-trial",{
        method:"POST",headers:{"Content-Type":"application/json"},signal:ctl.signal,body:JSON.stringify(body)
      });
      if(!response.ok) throw Error(response.status===401?"Sign in again to check rates.":response.status===403?(staff?"Staff access and two-factor sign-in required.":"Verify your company before requesting live prices."):
        response.status===429?"Too many checks. Try again in a minute.":response.status===400?"Check your parcel details and postcode.":"Live pricing is unavailable. Please retry.");
      const result=await response.json();
      if(!Array.isArray(result.options)) throw Error("Sign in again to check rates.");
      if(active.current!==ctl)return;
      const items:Rate[]=result.options.filter((o:Rate)=>o.priceMinor>0 && (staff || o.source==="live"));
      if(!items.length){
        setMessage(result.notes?.some((n:string)=>n.includes("unavailable"))?"Live pricing unavailable. Try again shortly.":"No service matched "+where+". Check the postcode, weight and contents or request a manual review.");
        return;
      }
      setRows(items);setMarkup(result.markupPct??null);collapse(!guides[dest]&&!postalMarkets.has(dest));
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
  const request=shipmentHref(dest,focus?[area.city,area.region,kg(weight),dims,goods[goodsType],focus.serviceName,focus.serviceCode,price(focus)].filter(Boolean).join(" · "):[area.city,area.region].filter(Boolean).join(", "));
  const summary=<div className={S.dims}>{[["Actual",kg(weight)],["Volumetric*",kg(volume)],["Reference*",kg((weights?.referenceG ?? 0)/1000)]].map(([title,n])=><div key={title}><small>{title}</small><b>{n}</b></div>)}</div>;
  const note=<p>* Reference only, using {dims} ÷ 5,000 and rounding up to 100 g. The carrier receives actual grams and whole centimetres rounded up. Final weight can vary by service.</p>;
  if(focus){
    const quote=[focus.serviceName,focus.serviceCode,parcel,savedAt,value>0?"Declared value "+money(Math.round(value*100),"CNY"):"","Shipping estimate "+price(focus),other(focus),transit(focus),importSummary(plan,focus),"Subject to reweighing, duties and any remote area fees. No booking or payment."].join("\n");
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
            <div className={S.line}><span>Import estimate</span><span>{importSummary(plan,focus)}</span></div>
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
    <GlobalRates destinations={destinations} select={(iso, grams, battery, packed) => {
      clear();
      setDest(iso);setValue(0);update(packed?.customs??emptyDeclaration());
      setPost(optionalPostal(iso) ? "" : (packed?.postcode ?? postalChoice(scope, iso, "")));
      setArea({city:"",region:""});
      choose(battery ? 1 : packed?.liquid ? 2 : 0);
      if (packed) setBox([packed.lengthCm,packed.widthCm,packed.heightCm]);
      setWeight(String(grams / 1000));
      requestAnimationFrame(() => shipmentForm.current?.scrollIntoView({block:"center"}));
    }} />
    <h2>{staff?"Rate comparison — cost and margin":"Air parcel price checker"}</h2>
    <p>Foshan warehouse · One air parcel · Prices may be cached for 5 minutes.</p>
    {!staff && <p className="mt-2">Air rates apply to dropshipping and samples. For other goods, <a className={S.link} href="/warehouse/shipment?mode=sea">request a sea freight quote</a>. Our team confirms cost and delivery time before dispatch.</p>}
    <div className={S.layout}>
      {compact&&<div className={S.summary}><div><b>{where}</b><p>{kg(weight)} · {dims} · {goods[goodsType]}</p></div><button className={S.link} onClick={()=>collapse(false)}>Edit</button></div>}
      <form ref={shipmentForm} className={[S.panel,S.form,compact?S.collapsed:""].join(" ")} onSubmit={check} onChange={clear}>
        <h3>Shipment</h3>
        <label>Destination<CountryPicker shipping label="Destination" name="country" countries={countries} value={dest} required
          postcodeMatches={query=>matchPostal(scope,query)} onChange={(country,query)=>{
            clear();
            setDest(country);setValue(0);update(emptyDeclaration());
            setArea({city:"",region:""});
            const next=optionalPostal(country)?"":postalChoice(scope,country,query);
            setPost(next);
            if (next || !needsPostcode(country)) requestAnimationFrame(() => {
              const form=shipmentForm.current;
              if (form?.matches(":valid")) form.requestSubmit();
            });
          }}/></label>
        {optionalPostal(dest)?<AreaFields country={dest} {...area} change={(city,region)=>setArea({city,region})}/>:<label>Postcode<PostalInput country={dest} scope={scope} required={needsPostcode(dest)} value={post} change={setPost}/></label>}
        <PostalPreview country={dest} postal={post}/>
        <fieldset><legend>Goods type</legend><div className={S.chips}>{goods.map((g,i)=><button key={g} type="button" aria-pressed={goodsType===i} onClick={()=>{clear();choose(i)}}>{g}</button>)}</div></fieldset>
        {goodsType===3&&<p>Clothing uses the general cargo rate.</p>}
        <div className={S.grid}>
          <label>Actual weight (kg)<input required type="number" step="0.001" min="0.001" max="30" value={weightInput} placeholder="1.20" onChange={e=>setWeight(e.target.value)}/></label>
          {!guides[dest]&&!postalMarkets.has(dest)&&<label>Declared value (¥)<input type="number" min="0" max="99999999" step="0.01" defaultValue={value||""} placeholder="Optional" onChange={e=>setValue(Number(e.target.value))}/></label>}
        </div>
        <ImportPanel key={dest} country={dest} draft={draft} update={d=>{update(d);setMessage("");expand(0)}}/>
        <fieldset><legend>Dimensions (cm)</legend><div className={S.dims}>{["Length","Width","Height"].map((n,i)=><input required key={n} aria-label={n+" (cm)"} type="number" value={box[i]||""} placeholder={n} min="0.1" max="300" step="0.1" onChange={e=>setBox(box.map((v,j)=>i===j?Number(e.target.value):v))}/>)}</div></fieldset>
        {volume>0&&<p>Volumetric estimate {kg(volume)} (÷5,000). {weight>0&&(weight>=volume?"Actual weight is higher or equal.":"Volumetric weight is higher.")}</p>}
        {box.some(n=>n>100)&&<div className={S.warn}>Large parcel · Confirm size limits and oversize charges before booking.</div>}
        {value>0&&<p>Insurance requires confirmation. The declared value is recorded in the estimate only.</p>}
        <button type="submit" disabled={busy||!!plan.error} className={S.primary}>{busy?"Checking services…":"Check prices"}</button>
      </form>
      <div className={S.stack} aria-live="polite">
        {rows.length===0?<div className={S.panel+" "+S.stack}>
          <h3>{busy?"Checking prices…":customsMessage||message?"Rate unavailable":needPost?"Postcode needed":"Compare air parcel services"}</h3>
          <p>{customsMessage||message||(needPost?"Enter the delivery postcode to check available services.":"Enter the packed weight and dimensions to compare delivery times and prices from Foshan.")}</p>
          {(customsMessage||message)&&!staff&&<a href={request}>Request a shipment for review</a>}
          {!message&&!busy&&volume>0&&<>{summary}{note}</>}
        </div>:<>
          <div className={S.banner}>{where} · Reference weight {kg(Math.max(weight,volume))} · {weight>=volume?"Actual":"Volumetric"}</div>
          {note}
          {rows.length<rawRows.length&&<p role="status">{reasons(plan,rawRows)}</p>}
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
                <div><h3>{r.serviceName}{r.priceMinor===least&&<span className={S.badge}>Cheapest</span>}{speed(r)&&<span className={S.fast}>Fastest</span>}</h3><p>{transit(r)} · {r.serviceCode}</p><p className="ob-import-summary">{importSummary(plan,r)}</p></div>
                <div className={S.price}><strong>{price(r)}</strong><small>{other(r)}</small></div>
                <button aria-expanded={open===i} onClick={()=>expand(open===i?-1:i)}>{open===i?"Hide":"Breakdown"}</button>
              </div>
              {open===i&&<div className={S.info}>
                <div className={S.line}><span>Freight including service fees</span><b>{price(r)}</b></div>
                <div className={S.line}><b>Shipping estimate</b><b>{price(r)}</b></div>
                <p>{importSummary(plan,r)}. Insurance excluded. Confirm remote-area fees.</p>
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
