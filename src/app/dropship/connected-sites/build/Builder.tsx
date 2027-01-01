"use client";
import {useState,useRef} from "react";
import {destinations,needsPostcode,validPostcode} from "@/lib/shipping-parcel";
import {publicLink,storeBrief,styles,type Style} from "@/lib/mcp-brief";
import {calculate,validTarget,type Market,type Offer,type Created,type RequestPlan,type Selection} from "@/lib/mcp-pricing";
import css from "./Builder.module.css";

const names=new Intl.DisplayNames(["en"],{type:"region"});
const countries=destinations.map(code=>({code,name:names.of(code)||code})).sort((a,b)=>a.name.localeCompare(b.name,"en"));
const usd=(n:number)=>"$"+(n/100).toFixed(2);

function CopyField({label,value,large=false}:{label:string;value:string;large?:boolean}){
  const input=useRef<HTMLTextAreaElement>(null);
  const [message,setMessage]=useState("");
  async function copy(){
    try{await navigator.clipboard.writeText(value);setMessage("Copied")}
    catch{input.current?.focus();input.current?.select();setMessage("Selected. Use your device’s Copy command.")}
  }
  return <div className={css.copy}>
    <div className={css.row}><strong>{label}</strong><button type="button" onClick={copy}>Copy {label}</button></div>
    <textarea aria-label={label} readOnly ref={input} rows={large?8:2} value={value}/>
    <span role="status">{message}</span>
  </div>;
}

export function Handoff({name,country,handle,style="Minimal",preview=false}:{
  name:string;country:string;handle:string;style?:Style;preview?:boolean
}){
  const url=preview?"https://example.invalid/api/storefront/mcp/"+handle:publicLink(handle);
  return <div className={css.handoff}>
    <CopyField label="MCP link" value={url}/>
    <p>In ChatGPT on the web, add a custom MCP server under Plugins. In Claude, add a custom connector in Settings. Choose no sign-in for this public catalogue. Each app needs its own setup and access may depend on your account.</p>
    <CopyField label="website prompt" large value={storeBrief(name,country,url,style)}/>
    <p>Select the connector in your chat and paste the prompt. Review the plan before building. Checkout starts in simulation. A gateway sandbox needs separate setup and approval. No real payments or orders. Automatic refresh needs server hosting.</p>
    {!preview&&<div className={css.buttons}><a href="https://chatgpt.com/" target="_blank" rel="noreferrer">Open ChatGPT ↗</a>
      <a href="https://claude.ai/" target="_blank" rel="noreferrer">Open Claude ↗</a></div>}
  </div>;
}

type Props={
 loadAction:(market:Market)=>Promise<Offer[]|null>;
 createAction:(plan:RequestPlan)=>Promise<Created|{error:string}>;
 preview?:boolean
};
const route="/dropship/connected-sites";
export default function Builder({loadAction,createAction,preview=false}:Props){
  const [name,setName]=useState(""),[country,setCountry]=useState(""),[postcode,setPostcode]=useState("");
  const [style,setStyle]=useState<Style>(styles[0]);
  const [offers,setOffers]=useState<Offer[]|null>(null);
  const [bulk,setBulk]=useState("30"),[targets,setTargets]=useState<Record<string,string>>({});
  const [query,setQuery]=useState(""),[only,setOnly]=useState(false);
  const [shared,consent]=useState(false),[busy,wait]=useState(false),[error,warn]=useState("");
  const [created,finish]=useState<Created|null>(null);
  const request=useRef("");
  const top=useRef<HTMLHeadingElement>(null);
  const market={country,postcode:postcode.trim(),name:name.trim()};
  const step=created?2:offers?1:0;
  const valid=country&&market.name&&validPostcode(country,postcode)&&!/[<>]/.test(name);
  const count=Object.keys(targets).length;
  const selected:Selection[]=[];
  for(const item of offers??[]){
    if(!Object.hasOwn(targets,item.id))continue;
    const target=Number(targets[item.id]);
    const price=calculate(item,target);
    if(price)selected.push({id:item.id,target,price:price.price,cost:price.cost});
  }
  const visible=offers?.filter(i=>(!only||Object.hasOwn(targets,i.id))&&
    (i.title+" "+i.category).toLowerCase().includes(query.trim().toLowerCase()))??[];
  function move(){requestAnimationFrame(()=>{top.current?.focus();top.current?.scrollIntoView({block:"start"})})}
  function update(next:Record<string,string>){setTargets(next);consent(false);warn("")}
  function change(id:string,value?:string){
    const next={...targets};
    if(value===undefined)delete next[id];else next[id]=value;
    update(next);
  }
  async function load(){
    if(!valid||busy)return;
    wait(true);warn("");consent(false);
    try{
      const data=await loadAction(market);
      if(!data)throw Error();
      const kept=Object.fromEntries(data.filter(x=>x.delivery&&Object.hasOwn(targets,x.id)).map(x=>[x.id,targets[x.id]]));
      update(kept);
      if(Object.keys(kept).length!==count)warn("Some items are no longer available. Review the updated selection.");
      setOffers(data);setQuery("");setOnly(false);move();
    }catch{warn("Could not verify products or delivery. Check your owner access and try again.")}
    finally{wait(false)}
  }
  async function generate(){
    if(busy||!shared||count===0||count!==selected.length)return;
    wait(true);warn("");
    try{
      request.current ||= crypto.randomUUID();
      const r=await createAction({...market,request:request.current,selected,consent:shared});
      if("error" in r){consent(false);warn(r.error);return}
      finish(r);move();
    }catch{consent(false);warn("Check Connected websites before retrying. We could not confirm creation.")}
    finally{wait(false)}
  }
  return <main className={css.builder}>
    <div className={css.row}>
      {preview?<b>OctopusB2B · Local preview</b>:<a href="/dropshipping">← Dropshipping</a>}
      <span className={css.badge}>Read-only MCP · Live payments off</span>
    </div>
    <h1 ref={top} tabIndex={-1}>MCP AI Store Builder</h1>
    {!preview && <nav aria-label="Website tools" className="mb-4 flex flex-wrap gap-x-5 text-sm font-semibold text-blue-800 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:underline">
      <a href={route}>Connected websites</a>
      <a href="/dropship/pushed?tab=import">My Products</a>
      <a href="/dropshipping?view=products">Find products</a>
    </nav>}
    {preview&&<p className={css.preview}>Sample products and prices. The example link is inactive. Nothing is saved or published.</p>}
    <ol className={css.steps}>{["Market","Products & margins","Link & prompt"].map((s,i)=>
      <li key={s} aria-current={i===step?"step":undefined} data-done={i<step}><span>{i<step?"✓":i+1}</span>{s}</li>)}</ol>
    <fieldset disabled={busy}>
    {step===0&&<div className={css.grid}>
      <form className={css.panel} onSubmit={e=>{e.preventDefault();void load()}}>
        <h2>Where will you sell?</h2>
        <p>Choose a market to check shipping costs for items in My Products.</p>
        <label>Selling country<select required value={country} onChange={e=>{setCountry(e.target.value);setPostcode("")}}>
          <option value="">Choose a country</option>{countries.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
        {country&&<label>Delivery postcode {needsPostcode(country)?"(required)":"(optional)"}<input maxLength={20} value={postcode} onChange={e=>setPostcode(e.target.value)}/></label>}
        <label>Store name<input required placeholder="e.g. Tide & Timber" value={name} maxLength={60} onChange={e=>setName(e.target.value)}/></label>
        <label>Website style<select value={style} onChange={e=>setStyle(e.target.value as Style)}>{styles.map(s=><option key={s}>{s}</option>)}</select></label>
        <button className={css.primary} disabled={!valid} type="submit">{busy?"Checking delivery…":"Choose products →"}</button>
      </form>
      <aside className={css.info}><small>CHATGPT  /  CLAUDE</small><h2>One catalogue for both AI tools</h2>
        <p>Choose products and set margins in one place. Your AI tool gets retail prices and product details. Your costs stay private.</p>
        <hr/><strong>What you’ll get</strong>
        <p>A read-only MCP link and a prompt for a storefront with a cart, guest checkout and a payment demo.</p>
      </aside>
    </div>}
    {offers&&!created&&<>
      <div className={css.row}><h2>{market.name} · {names.of(country)} · USD</h2>
        <div className={css.buttons}><button onClick={()=>{if(count&&!confirm("Clear this selection and change the market?"))return;setOffers(null);update({});move()}}>Edit market</button>
        <button onClick={load}>Refresh prices</button></div></div>
      <div className={css.grid}>
        <section className={css.panel}>
          <div className={css.row}><h2>My Products</h2><button aria-pressed={only} onClick={()=>setOnly(!only)}>{only?"Show all":"Selected only"} ({count})</button></div>
          <input type="search" aria-label="Search products" value={query} placeholder="Search products or categories" onChange={e=>setQuery(e.target.value)}/>
          {visible.length>0&&<div className={css.buttons}>
            <button disabled={!validTarget(Number(bulk))||!visible.some(i=>!Object.hasOwn(targets,i.id)&&calculate(i,Number(bulk)))}
              onClick={()=>update({...Object.fromEntries(visible.filter(i=>calculate(i,Number(bulk))).map(i=>[i.id,bulk])),...targets})}>Select available results</button>
            <button disabled={!visible.some(i=>Object.hasOwn(targets,i.id))} onClick={()=>{
              const next={...targets};for(const row of visible)delete next[row.id];update(next)
            }}>Deselect results</button>
          </div>}
          {!offers.length?<p>No eligible single-unit products. {!preview&&<a href="/dropship/pushed?tab=import">Review My Products</a>}</p>:!visible.length?<p>No products match this view.</p>:null}
          {visible.map(item=>{
            const checked=Object.hasOwn(targets,item.id);
            const target=checked?targets[item.id]:bulk;
            const quote=calculate(item,Number(target));
            const available=!!calculate(item,15);
            return <article className={css.product} key={item.id} data-selected={checked}>
              <label className={css.pick}>
                <input type="checkbox" checked={checked} disabled={!available}
                  onChange={()=>change(item.id,checked?undefined:bulk)}/>
                {item.image&&<img alt="" src={item.image} loading="lazy" referrerPolicy="no-referrer"/>}
                <span><strong>{item.title}</strong><small>{item.category}</small></span>
              </label>
              {!available?<p>Unavailable for this market. Check stock and shipping.</p>:<>
                <div className={css.figures}>
                  <span>Delivered cost<b>{usd(item.goodsCents+item.handlingCents+item.delivery!)}</b></span>
                  <label>Margin %<input type="number" min={15} max={70} step={1} aria-label={"Margin for "+item.title} value={target}
                    disabled={!checked} onChange={e=>change(item.id,e.target.value)}/></label>
                  <span>Retail price<b>{quote?usd(quote.price):"—"}</b></span>
                  <span>Est. profit<b>{quote?usd(quote.profit):"—"}</b></span>
                </div>
                {checked&&!quote&&<p role="alert">Use a whole margin from 15% to 70% within the price limit.</p>}
                <small>Goods {usd(item.goodsCents)} · Handling {usd(item.handlingCents)} · Delivery {usd(item.delivery!)}</small>
              </>}
            </article>
          })}
        </section>
        <aside className={css.panel}>
          <h2>{count} of {offers.length} selected</h2>
          <p>Margin is the share of the selling price left after delivery, handling and a 3% estimated fee. Taxes are excluded.</p>
          <label>Default margin (%)<input type="number" min={15} max={70} value={bulk} onChange={e=>setBulk(e.target.value)}/></label>
          <button disabled={!count||!validTarget(Number(bulk))} onClick={()=>update(Object.fromEntries(Object.keys(targets).map(id=>[id,bulk])))}>Apply to selected</button>
          {!validTarget(Number(bulk))&&<p>Use a whole percentage from 15 to 70.</p>}
          <hr/>
          <p>Retail prices are saved in USD. Review them again when costs change.</p>
          <label className={css.pick}><input type="checkbox" checked={shared} onChange={e=>consent(e.target.checked)}/>
            Anyone with this link can read selected products, retail prices and future visible additions.</label>
          <button className={css.primary} disabled={!shared||!count||selected.length!==count} onClick={generate}>
            {busy?"Checking prices…":preview?"Preview link & prompt →":"Create MCP link & prompt →"}</button>
          {error&&<p role="alert">{error}</p>}
        </aside>
      </div>
    </>}
    {created&&<section className={css.panel}>
      <h2>{market.name} · {names.of(country)}</h2>
      <p>{created.count} selected · USD · {style} design · Read-only catalogue</p>
      {preview&&<p>Example only. Use a live connection from OctopusB2B to connect your AI app.</p>}
      <Handoff name={market.name} country={country} handle={created.handle} style={style} preview={preview}/>
      {!preview?<a href={route+"?site="+created.id}>Manage products or disable this link →</a>:
        <button onClick={()=>{finish(null);consent(false);move()}}>Back to products</button>}
    </section>}
    </fieldset>
    {step===0&&error&&<p role="alert">{error}</p>}
  </main>;
}
