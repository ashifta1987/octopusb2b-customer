"use client";
import type {LinkChoice} from "@/lib/juniper";
import {SellingCountry} from "@/components/country/country-picker";
import {useState,useRef,useLayoutEffect} from "react";
import {destinations,needsPostcode,validPostcode} from "@/lib/shipping-parcel";
import {publicLink,storeBrief,styles,type Style} from "@/lib/mcp-brief";
import {calculate,quoteInput,type PriceInput,feeBp,validTarget,type Market,type Offer,type Created,type RequestPlan,type Selection} from "@/lib/mcp-pricing";
import {ThemeBank,themeRPC,SavedTheme} from "./ThemeBank";
import {type Theme,type Sample,forStyle,themePrompt} from "@/lib/theme-bank";
import css from "./Builder.module.css";

const names=new Intl.DisplayNames(["en"],{type:"region"});
const styleNotes:Record<Style,string>={
  Minimal:"Clean product grids, simple type and generous spacing.",
  Editorial:"Large photography, collection stories and bold headlines.",
  Colourful:"Bright accents, playful typography and lively product cards.",
  Classic:"Traditional navigation, balanced layouts and familiar product pages."
};
const usd=(n:number)=>"$"+(n/100).toFixed(2);

function WarehouseFacts({item}:{item:Offer}){
  const {units,warehouse:w}=item;
  const cleared=w?.qc!==false;
  const rows=[
    {icon:"M2 21V8l10-5 10 5v13H2Zm4 0V10h12v11M6 14h12M6 18h12",
      text:units!=null? "Own stock: "+units.toLocaleString("en-US"):w?"Supplier stock · quantity unknown":"Stock unconfirmed",ok:(units??0)>0},
    {icon:"M8 5H4v17h16V5h-4M8 3h8v4H8zM8 14l3 3 5-6",
      text:w?.qc==null?"QC pending verification":w.qc?"QC passed":"QC failed",ok:w?.qc===true},
    {icon:"M3 17H2V5h12v12H7m7-9h4l4 5v4h-2m-4 0h-2M7 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0m13 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
      text:w?.ready==null?"Shipping unconfirmed":cleared&&w.ready?"Ready to ship":"Not ready to ship",ok:cleared&&w?.ready===true},
    {icon:"M12 2 2 7v10l10 5 10-5V7L12 2Zm0 20V12L2 7m10 5 10-5M7 4.5l10 5",
      text:w?.samples==null?"Samples unconfirmed":cleared&&w.samples?"Samples available":"Samples unavailable",ok:cleared&&w?.samples===true}
  ];
  return <ul className={css.warehouse} aria-label="Warehouse availability">
    {rows.map(row=><li key={row.icon} data-confirmed={row.ok}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={row.icon}/></svg>
      {row.text}
    </li>)}
  </ul>
}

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

type Delivery={name:string;country:string;handle:string;style?:Style;preview?:boolean;site?:string;theme?:Theme;items?:Sample[]};
export function Handoff(props:Delivery){
  if(props.site&&!props.theme)return <SavedTheme site={props.site}>{t=><Prompts {...props} theme={t??undefined}/>}</SavedTheme>;
  return <Prompts {...props}/>;
}
function OpenAssistant({prompt}:{prompt:string}){
  const [status,setStatus]=useState<"idle"|"copied"|"blocked">("idle");
  async function copyPrompt(){
    // Start the write during the click, before the new tab takes focus.
    try{
      await navigator.clipboard.writeText(prompt);
      setStatus("copied");
    }catch{
      setStatus("blocked");
    }
  }
  return <>
    <p>Opening ChatGPT or Claude copies the complete prompt. Paste it into your chat to review it before sending.</p>
    <div className={css.buttons}>
      <a href="https://chatgpt.com/" target="_blank" rel="noreferrer" onClick={copyPrompt}>Open ChatGPT ↗</a>
      <a href="https://claude.ai/" target="_blank" rel="noreferrer" onClick={copyPrompt}>Open Claude ↗</a>
    </div>
    <div role="status">
      {status==="copied"&&"Complete prompt copied. Paste it into your chat."}
      {status==="blocked"&&"Automatic copy was blocked. Copy the complete prompt below before pasting into your chat."}
    </div>
    {status==="blocked"&&<CopyField label="prompt for chat" large value={prompt}/>}
  </>;
}

function Prompts({name,country,handle,style="Minimal",preview=false,site,theme,items=[]}:Delivery){
  const url=preview?"https://example.invalid/api/storefront/mcp/"+handle:publicLink(handle);
  const [design,setDesign]=useState<Style>(style);
  const [look,apply]=useState(theme);
  const [updated,notify]=useState(false);
  const completePrompt=storeBrief(name,country,url,design,look??forStyle(design));
  return <div className={css.handoff}>
    <h3>1. Connect your catalogue</h3>
    <CopyField label="MCP link" value={url}/>
    <p>Add this link as a custom MCP connector in ChatGPT or Claude. Choose no authentication. Anyone with the link can read the shared catalogue. Connector availability depends on your account.</p>
    <h3>2. Copy the complete prompt</h3>
    <ThemeBank editing connected={site&&!preview?{id:site,name,country}:undefined} value={look??forStyle(design)} items={items} name={name} offline={preview}
     onApply={async t=>{
       if(site&&!preview&&await themeRPC("save",site,t)!==true)throw Error();
       apply(t);notify(true);
     }}/>
    {updated&&<p role="status">Prompt updated. Paste it in your original AI conversation to redesign the website. Your MCP link stays the same.</p>}
    <CopyField key={JSON.stringify(look)+design} label="complete prompt" large value={completePrompt}/>
    <details><summary>Copy the theme or website instructions separately</summary>
    <CopyField label="theme prompt" value={themePrompt(look??forStyle(design),url)}/>
    <label>Prompt style<select value={design} onChange={e=>setDesign(e.target.value as Style)}>{styles.map(s=><option key={s}>{s}</option>)}</select></label>
    <small>{styleNotes[design]} This style affects only the separate website prompt.</small>
    <CopyField key={design} label="website prompt" large value={storeBrief(name,country,url,design)}/>
    </details>
    <h3>3. Build a private preview</h3>
    <p>Select the connector in your chat, paste the prompt and review the plan. Checkout is simulated. A gateway sandbox requires separate approval and setup. Real payments and order submission stay off.</p>
    <h3>4. Check before publishing</h3>
    <p>In your website editor, compare products and USD prices with this catalogue. Test mobile navigation and the simulated cart. Publish there only when ready. Sharing the catalogue does not publish a website.</p>
    {!preview&&<OpenAssistant key={completePrompt} prompt={completePrompt}/>}
  </div>;
}

type Props={
 links?:LinkChoice[];
 loadAction:(market:Market)=>Promise<Offer[]|null>;
 createAction:(plan:RequestPlan)=>Promise<Created|{error:string}>;
 preview?:boolean
};
const route="/dropship/connected-sites";
export default function Builder({loadAction,createAction,preview=false,links}:Props){
  const [name,setName]=useState(""),[country,setCountry]=useState(""),[postcode,setPostcode]=useState("");
  const [theme,choose]=useState<Theme>();
  const [phase,advance]=useState<"products"|"themes"|"review">("products");
  const [checkedAt,setCheckedAt]=useState("");
  const [offers,setOffers]=useState<Offer[]|null>(null);
  const [bulk,setBulk]=useState("30"),[targets,setTargets]=useState<Record<string,PriceInput>>({});
  const [query,setQuery]=useState(""),[only,setOnly]=useState(false);
  const [shared,consent]=useState(false),[busy,wait]=useState(false),[error,warn]=useState("");
  const [pricedOnly,setPricedOnly]=useState(false);
  const [created,finish]=useState<Created|null>(null);
  const request=useRef("");
  const top=useRef<HTMLHeadingElement>(null);
  const review=useRef<HTMLElement>(null);
  const feedback=useRef<HTMLParagraphElement>(null);
  const list=useRef<HTMLElement>(null);
  function jump(el:HTMLElement|null){
    el?.focus({preventScroll:true});
    el?.scrollIntoView({block:"start"});
  }
  const market={country,postcode:postcode.trim(),name:name.trim()};
  const step=created?3:!offers?0:phase==="products"?1:phase==="themes"?2:3;
  const badName=/[<>]/.test(name)||Array.from(name).some(c=>c.charCodeAt(0)<32)||Boolean(name&&!market.name);
  const badPostcode=Boolean(country&&!validPostcode(country,postcode));
  const valid=Boolean(country&&market.name&&!badPostcode&&!badName);
  const bulkValid=validTarget(Number(bulk));
  const count=Object.keys(targets).length;
  const selected:Selection[]=[];
  for(const item of offers??[]){
    if(!Object.hasOwn(targets,item.id))continue;
    const input=targets[item.id];
    const target=typeof input==="string"?Number(input):null;
    const price=quoteInput(item,input);
    if(price)selected.push({id:item.id,target,price:price.price,cost:price.cost});
  }
  const visible=offers?.filter(i=>(!pricedOnly||!!calculate(i,15))&&(!only||Object.hasOwn(targets,i.id))&&
    (i.title+" "+i.category).toLowerCase().includes(query.trim().toLowerCase()))??[];
  const availableCount=offers?.filter(i=>calculate(i,15)).length??0;
  const invalid=count-selected.length;
  const byId=new Map(selected.map(row=>[row.id,row.price]));
  const chosen=offers?.filter(i=>Object.hasOwn(targets,i.id))??[];
  const samples=chosen.map(i=>({title:i.title,category:i.category,image:i.image,priceCents:byId.get(i.id)}));
  const [focusMargin,setFocusMargin]=useState("");
  function fixMargin(){
    const first=chosen.find(i=>!byId.has(i.id));
    if(!first)return;
    setOnly(true);setPricedOnly(false);setQuery("");setFocusMargin((typeof targets[first.id]==="string"?"margin-":"retail-")+first.id);
  }
  useLayoutEffect(()=>{
    if(!focusMargin)return;
    jump(document.getElementById(focusMargin));
    setFocusMargin("");
  },[focusMargin]);
  function showSelection(){
    setOnly(true);setPricedOnly(false);setQuery("");
    jump(list.current);
  }
  // Place focus during the transition, before a user can begin editing the next step.
  const previousStep=useRef(step);
  useLayoutEffect(()=>{
    if(error)jump(feedback.current);
    else if(previousStep.current!==step||created)jump(top.current);
    previousStep.current=step;
  },[step,error,created]);
  function update(next:Record<string,PriceInput>){setTargets(next);consent(false);warn("")}
  function change(id:string,value?:PriceInput){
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
      const kept=Object.fromEntries(data.filter(x=>calculate(x,15)&&Object.hasOwn(targets,x.id)).map(x=>[x.id,targets[x.id]]));
      update(kept);
      if(Object.keys(kept).length!==count)warn("Some items are no longer available. Review the updated selection.");
      setCheckedAt(new Date().toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",second:"2-digit"}));
      setOffers(data);setPricedOnly(false);setQuery("");setOnly(false);
    }catch{warn("Could not verify products or delivery. Check your owner access and try again.")}
    finally{wait(false)}
  }
  async function generate(){
    if(step!==3||created||!theme||busy||!bulkValid||!shared||count===0||count!==selected.length)return;
    wait(true);warn("");
    try{
      request.current ||= crypto.randomUUID();
      const r=await createAction({...market,request:request.current,selected,consent:shared,theme});
      if("error" in r){consent(false);warn(r.error);return}
      finish(r);
    }catch{consent(false);warn("Check Connected websites before retrying. We could not confirm creation.")}
    finally{wait(false)}
  }
  return <main className={css.builder} data-products={step===1}>
    <div className={css.row}>
      {preview?<b>OctopusB2B · Local preview</b>:<a href="/dropshipping">← Dropshipping</a>}
      <span className={css.badge}>Read-only MCP · Payments and orders off</span>
    </div>
    <h1 ref={top} tabIndex={-1}>MCP AI Store Builder</h1>
    {!preview && <nav aria-label="Website tools" className="mb-4 flex flex-wrap gap-x-5 text-sm font-semibold text-blue-800 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:underline">
      <a href={route}>Connected websites</a>
      <a href="/dropship/pushed?tab=import">My Products</a>
      <a href="/dropshipping?view=products">Find products</a>
    </nav>}
    {preview&&<p className={css.preview}>Sample products and prices. The example link is inactive. Nothing is saved or published.</p>}
    <ol aria-label="Builder progress" className={css.steps}>{["Market","Products & margins","Select theme","Link & prompt"].map((s,i)=>
      <li key={s} aria-current={i===step?"step":undefined} data-done={i<step}><span>{i<step?"✓":i+1}</span>{s}</li>)}</ol>
    <fieldset disabled={busy}>
    {step===0&&<div className={css.grid}>
      <form className={css.panel} onSubmit={e=>{e.preventDefault();void load()}}>
        <h2>Where will you sell?</h2>
        <p>We’ll check delivery and calculate USD prices for items in My Products. Nothing is shared until you create a link.</p>
        {count>0&&<p className={css.note}>We’ll recheck your {count} selected {count===1?"product":"products"} and keep your pricing choices for eligible items.</p>}
        <div className={css.fields}>
        <div><label htmlFor="mcp-country">Selling country</label>
          <SellingCountry id="mcp-country" codes={destinations} value={country} onChange={code=>{setCountry(code);setPostcode("")}}/>
        </div>
        {country&&<label>Delivery postcode {needsPostcode(country)?"(required)":"(optional)"}<input required={needsPostcode(country)} aria-invalid={badPostcode} aria-describedby={badPostcode?"postal-help":undefined} maxLength={20} value={postcode} onChange={e=>setPostcode(e.target.value)}/>
        {badPostcode&&<small id="postal-help" className={css.issue}>{postcode.trim()?"Use letters, numbers, spaces or hyphens.":"Enter a postcode to check delivery."}</small>}</label>}
        </div>
        <label>Store name<input aria-invalid={badName} aria-describedby={badName?"name-help":undefined} required placeholder="e.g. Tide & Timber" value={name} maxLength={60} onChange={e=>setName(e.target.value)}/>{badName&&<small className={css.issue} id="name-help">Enter a name without angle brackets or control characters.</small>}</label>
        {error&&<p ref={feedback} tabIndex={-1} role="alert">{error}</p>}
        <button className={css.primary} disabled={!valid} type="submit">{busy?"Checking delivery…":"Choose products →"}</button>
      </form>
      <aside className={css.info}><small>CHATGPT  /  CLAUDE</small><h2>Build your store with AI</h2>
        <p>Choose products and set retail prices or margins. Your AI tool sees retail prices and product details. Your costs stay private.</p>
        <hr/><strong>What you’ll get</strong>
        <ul><li>A read-only catalogue link</li><li>50 free themes and paid theme previews</li><li>A complete website prompt in your chosen style</li><li>A plan for a cart and simulated checkout</li></ul>
      </aside>
    </div>}
    {offers&&step===1&&<>
      <div className={css.row}><h2>{market.name} · {names.of(country)} · USD</h2>
        <div className={css.buttons}><button onClick={()=>{setOffers(null);consent(false);warn("")}}>Edit market</button>
        <button onClick={load}>Refresh prices &amp; stock</button></div></div>
      {!preview&&checkedAt&&<small role="status">Prices and warehouse data checked {checkedAt} · Local time</small>}
      <div className={css.grid}>
        <section ref={list} tabIndex={-1} aria-label="Product selection" className={css.panel}>
          <div className={css.row}><h2>My Products</h2><button aria-pressed={only} onClick={()=>{setOnly(!only);setQuery("")}}>{only?"Show all":"Selected only"} ({count})</button></div>
          <input type="search" aria-label="Search products" value={query} placeholder="Search products or categories" onChange={e=>setQuery(e.target.value)}/>
          <div className={css.row}>
            <small role="status">{visible.length} shown · {availableCount} available in {names.of(country)} · {count} selected</small>
            <button type="button" aria-pressed={pricedOnly} onClick={()=>setPricedOnly(!pricedOnly)}>{pricedOnly?"Include unavailable":"Available only"}</button>
            {(only||query||pricedOnly)&&<button onClick={()=>{setOnly(false);setPricedOnly(false);setQuery("")}}>Clear filters</button>}
          </div>
          {!bulkValid&&<p role="alert">Set the default margin to a whole number from 15 to 70 to select more products.</p>}
          {offers.length>0&&!availableCount&&<p className={css.note}>No delivery quotes are available. Check the market and postcode or refresh prices.</p>}
          {visible.length>0&&<div className={css.buttons}>
            <button disabled={!bulkValid||!visible.some(i=>!Object.hasOwn(targets,i.id)&&calculate(i,Number(bulk)))}
              onClick={()=>update({...Object.fromEntries(visible.filter(i=>calculate(i,Number(bulk))).map(i=>[i.id,bulk])),...targets})}>Select available results</button>
            <button disabled={!visible.some(i=>Object.hasOwn(targets,i.id))} onClick={()=>{
              const next={...targets};for(const row of visible)delete next[row.id];update(next)
            }}>Deselect results</button>
          </div>}
          {!offers.length?<p>No eligible single-unit products. {!preview&&<a href="/dropship/pushed?tab=import">Review My Products</a>}</p>:!visible.length?<p>No products match this view.</p>:null}
          {visible.length>0&&<p>Choose products for your website, then edit either the retail price or the margin. Prices are in USD per item and include delivery to {names.of(country)}.</p>}
          <div className={css.cards}>
          {visible.map(item=>{
            const checked=Object.hasOwn(targets,item.id);
            const input=checked?targets[item.id]:bulk;
            const quote=quoteInput(item,input);
            const manual=typeof input!=="string";
            const retail=manual?input.retail:quote?(quote.price/100).toFixed(2):"";
            const target=manual?(quote?(100*quote.profit/quote.price).toFixed(2):""):input;
            const available=!!calculate(item,15);
            return <article className={css.product} key={item.id} data-selected={checked}>
              <label className={css.photo} htmlFor={"pick-"+item.id}>
                {item.image?<img alt={item.title} src={item.image} loading="lazy" referrerPolicy="no-referrer"/>:<span>Image unavailable</span>}
                {checked&&<span className={css.mark}>✓ Selected</span>}
              </label>
              <div className={css.caption}>
                <small>{item.category||"My Products"}</small>
                <h3>{item.title}</h3>
              </div>
              {!available?<p>Unavailable for this market. Check stock and shipping.</p>:<>
                <div className={css.figures}>
                  <label>Retail price ($)<input id={"retail-"+item.id} inputMode="decimal" aria-label={"Retail price in USD for "+item.title}
                    value={retail} aria-invalid={checked&&manual&&!quote} disabled={!checked}
                    onChange={e=>change(item.id,{retail:e.target.value})}/></label>
                  <span>Est. profit<b>{quote?usd(quote.profit):"—"}</b></span>
                  <span>Delivered cost<b>{usd(item.goodsCents+item.handlingCents+item.delivery!)}</b></span>
                  <label>Margin %<input type="number" min={15} max={70} step={manual?"any":1} id={"margin-"+item.id} inputMode="numeric" aria-label={"Margin for "+item.title} value={target}
                    aria-invalid={checked&&!manual&&!quote} disabled={!checked} onChange={e=>change(item.id,e.target.value)}/></label>
                </div>
                {checked&&!quote&&<p role="alert">{manual?"Enter a USD price with up to two decimals that leaves a 15% to 70% margin after fees.":"Enter a whole margin from 15% to 70% within the price limit."}</p>}
                <dl className={css.costs}>
                  <div><dt>Goods</dt><dd>{usd(item.goodsCents)}</dd></div>
                  <div><dt>Handling</dt><dd>{usd(item.handlingCents)}</dd></div>
                  <div className={css.delivery}><dt>Delivery included</dt><dd>{usd(item.delivery!)}</dd></div>
                  <div><dt>Est. fee ({feeBp/100}%)</dt><dd>{quote?usd(quote.fee):"—"}</dd></div>
                </dl>
              </>}
              {!preview&&<WarehouseFacts item={item}/>}
              <label className={css.pick}>
                <input id={"pick-"+item.id} type="checkbox" aria-label={"Select "+item.title} checked={checked} disabled={!available||(!checked&&!bulkValid)}
                  onChange={()=>change(item.id,checked?undefined:bulk)}/>
                {!available?"Unavailable":checked?"Selected · Deselect":bulkValid?"Select product":"Set margin first"}
              </label>
            </article>
          })}
          </div>
          {offers.length>0&&<div className={css.quick}>
            <strong>{count} selected</strong>
            <button onClick={()=>invalid&&bulkValid?fixMargin():jump(review.current)}>{!bulkValid?"Set margin ↓":invalid?"Fix prices":count?"Review prices ↓":"Set margin ↓"}</button>
          </div>}
        </section>
        <aside ref={review} tabIndex={-1} aria-label="Review products" className={css.panel}>
          <h2>{count} of {offers.length} selected</h2>
          <small>Margin is your share of the retail price after goods, handling, delivery and an estimated 3% fee. Taxes are excluded.</small>
          <label>Default margin (%)<input type="number" min={15} max={70} aria-invalid={!bulkValid} value={bulk} onChange={e=>{setBulk(e.target.value);consent(false)}}/></label>
          <small>New selections use this margin. Apply it below to replace individual prices and margins, including filtered items.</small>
          <button disabled={!count||!validTarget(Number(bulk))} onClick={()=>update(Object.fromEntries(Object.keys(targets).map(id=>[id,bulk])))}>Apply to selected</button>
          {!validTarget(Number(bulk))&&<p>Use a whole percentage from 15 to 70.</p>}
          <hr/>
          {count>0?<div className={css.summary}>
            <div className={css.row}><strong>Retail prices · USD</strong><button onClick={showSelection}>Edit selection</button></div>
            <ul>{chosen.map(i=>{
              const price=byId.get(i.id);
              return <li key={i.id}><span>{i.title}</span><b>{price?usd(price):"Check price"}</b></li>
            })}</ul>
            {invalid>0&&<p role="alert">Correct {invalid} invalid {invalid===1?"price":"prices"} before sharing. <button type="button" onClick={fixMargin}>Go to invalid price</button></p>}
          </div>:<button onClick={()=>jump(list.current)}>Choose items from My Products ↑</button>}
          {count>0&&<p className={css.note}><strong>{market.name} · {names.of(country)} · USD</strong><br/>{count} {count===1?"item":"items"} selected{count>visible.filter(i=>Object.hasOwn(targets,i.id)).length?" including items outside this filter":""}. Next, preview your selection in the Theme Bank.</p>}
          <button type="button" className={css.primary} disabled={!count||!!invalid||!bulkValid}
            onClick={()=>{consent(false);warn("");advance("themes")}}>Select theme →</button>
          {error&&<p ref={feedback} tabIndex={-1} role="alert">{error}</p>}
        </aside>
      </div>
    </>}
    {step===2&&<section className={css.panel}>
      <div className={css.row}>
        <div><h2>Select theme</h2><p>{market.name} · {count} {count===1?"product":"products"} · USD</p></div>
        <button type="button" onClick={()=>advance("products")}>← Back to products</button>
      </div>
      <ThemeBank inline links={links} name={market.name} items={samples} value={theme??forStyle("Minimal")} offline={preview}
        onApply={async t=>{choose(t);consent(false);warn("");advance("review")}}/>
    </section>}
    {step===3&&!created&&theme&&<section className={css.panel}>
      <div className={css.row}>
        <h2>Review your catalogue</h2>
        <div className={css.buttons}>
         <button type="button" onClick={()=>{advance("products");consent(false);warn("")}}>Edit products</button>
         <button type="button" onClick={()=>{advance("themes");consent(false);warn("")}}>Change theme</button>
        </div>
      </div>
      <p>{market.name} · {names.of(country)} · {theme.name} · {count} {count===1?"product":"products"}</p>
      <div className={css.summary}>
       <strong>Retail prices · USD</strong>
       <ul>{chosen.map(i=><li key={i.id}><span>{i.title}</span><b>{usd(byId.get(i.id)!)}</b></li>)}</ul>
      </div>
      <small>We’ll recheck prices before creating the public catalogue link. Your website stays unpublished.</small>
      <label className={css.pick}><input type="checkbox" disabled={!count||!!invalid||!bulkValid} checked={shared} onChange={e=>consent(e.target.checked)}/>
        Anyone with this link can read selected products, retail prices, your design, logo and future visible additions. I agree to share them.</label>
      <button className={css.primary} disabled={!shared||!count||selected.length!==count||!bulkValid} onClick={generate}>
        {busy?"Checking prices…":preview?"Preview link & prompt →":"Create MCP link & prompt →"}</button>
      {error&&<p ref={feedback} tabIndex={-1} role="alert">{error}</p>}
    </section>}
    {created&&<section className={css.panel}>
      <h2>{market.name} · {names.of(country)}</h2>
      <p>{created.count} selected · USD · Read-only catalogue</p>
      {preview&&<p>Example only. Use a live connection from OctopusB2B to connect your AI app.</p>}
      <p role="status">Your catalogue link is ready. Your website has not been published. Follow the steps below to build a private preview.</p>
      <Handoff name={market.name} country={country} handle={created.handle} theme={theme} site={created.id} items={samples} preview={preview}/>
      {!preview?<a href={route+"?site="+created.id}>Manage products or disable this link →</a>:
        <button onClick={()=>{finish(null);advance("products");consent(false)}}>Back to products</button>}
    </section>}
    </fieldset>

  </main>;
}
