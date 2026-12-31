"use client";
import {useState} from "react";
import {projectReport} from "./actions";
import {visibleIds,type Project,type Report,type Settings,type Websites,type Workspace} from "./model";
import {themes} from "@/lib/store-design";
import css from "./Stores.module.css";

type Props={data:Settings;change:(w:Workspace)=>void};
const groups=[
 ["Business & market",["business","Business name"],["description","Store description",500],["category","Business category"],["audience","Target customer"],["language","Content language"],["zone","Time zone"]],
 ["Contact & social links",["email","Public support email"],["phone","Phone"],["whatsapp","WhatsApp including country code"],["address","Business address"],["hours","Opening hours"],["instagram","Instagram URL"],["facebook","Facebook URL"],["social","Other social URL"]],
 ["Information & policies",["announcement","Announcement"],["shipping","Delivery information",1500],["returns","Returns and refunds",1000],["privacy","Privacy policy",3000],["terms","Terms and conditions",3000],["customTitle","Additional information title"],["customPage","Additional information",2200]]
] as const;
export function Profile({data,change}:Props){
 const profile=data.workspace?.profile??{};
 return <div className={css.groups}>{groups.map(([title,...fields])=><details key={title}><summary>{title}</summary>
 <p>{title==="Business & market"?"Prices are in USD. Language describes your copy and does not translate it. Category and target customer are private.":"These optional fields appear on the website after publication. Enter only public business information."}</p>
 {title==="Business & market"&&<div className={css.fields}>
 <label>Additional display currency<select value={profile.currency??"USD"} onChange={e=>change({profile:{...profile,currency:e.target.value,rate:""}})}>{["USD","GBP","EUR","AED","INR","AUD","CAD","SAR","CNY","SGD","JPY","NZD"].map(code=><option key={code} value={code}>{code==="USD"?"USD only":code+" estimate alongside USD"}</option>)}</select></label>
 {profile.currency&&profile.currency!=="USD"&&<label>{profile.currency} per USD · manual rate<input inputMode="decimal" value={profile.rate??""} onChange={e=>change({profile:{...profile,rate:e.target.value}})}/><small>Update this estimate when rates change. USD prices stay fixed.</small></label>}
 </div>}
 <div className={css.fields}>{fields.map(field=>{
 const [key,label]=field;
 const update=(value:string)=>change({profile:{...profile,[key]:value}});
 return <label key={key}>{label}{field.length===3?<textarea maxLength={field[2]} rows={3} value={profile[key]??""} onChange={e=>update(e.target.value)}/>:<input type={key==="email"?"email":key==="phone"?"tel":"text"} maxLength={160} value={profile[key]??""} onChange={e=>update(e.target.value)}/>}</label>
 })}</div></details>)}</div>
}
export function Looks({data,choose}:{data:Settings;choose:(v:string)=>void}){
 const [q,query]=useState("");
 const matches=themes.filter(t=>(t.name+" "+t.mood+" "+t.layout).toLowerCase().includes(q.toLowerCase()));
 return <details className={css.looks}><summary>Browse {themes.length} themes · {themes.find(t=>t.id===data.preset)?.name}</summary>
 <input type="search" aria-label="Filter themes" placeholder="Try Minimal, Dark or Sport" value={q} onChange={e=>query(e.target.value)}/>
 <div>{matches.map(t=><button key={t.id} aria-pressed={t.id===data.preset} onClick={()=>choose(t.id)}>
 <span style={{background:t.paper,color:t.accent,fontFamily:t.font==="serif"?"Georgia":"Arial"}}>Aa <i style={{background:t.accent}}/></span>
 {t.name}<small>{t.mood}</small></button>)}{!matches.length&&<p>No matching themes.</p>}</div></details>
}
export function Rules({data,change}:Props){
 const w=data.workspace??{};
 return <details className={css.rules}><summary>Pricing rules & cost allowances</summary>
 <p>These estimates affect your profit and suggestions. They do not collect tax or activate payments. Publication also checks the standard 3% fee.</p>
 <div className={css.fields}>{([["fee","Payment fee (%)",3,0,20],["tax","Tax reserve (%)",0,0,20],["ad","Advertising per order (USD)",0,0,10000],["minimum","Minimum margin (%)",15,15,70]] as const).map(([key,label,value,min,max])=><label key={key}>{label}<input type="number" min={min} max={max} step={key==="minimum"?1:0.01} defaultValue={w[key]??value} onChange={e=>change({[key]:e.target.value===""?value:Number(e.target.value)})}/></label>)}
 <label>Round suggestions<select value={w.round??"99"} onChange={e=>change({round:e.target.value})}><option value="99">End in .99</option><option value="00">Whole dollars</option><option value="exact">Nearest cent up</option></select></label></div>
 <p>Use Reprice all to apply your rules to existing prices.</p></details>
}
export function Management({project,restore}:{project:Project;restore:(d:Settings)=>void}){
 const [report,set]=useState<Report|null>(),[busy,wait]=useState(false);
 async function read(){
  wait(true);
  try{set(await projectReport(project.id))}catch{set(null)}finally{wait(false)}
 }
 return <details className={css.rules} onToggle={e=>{if(e.currentTarget.open&&!report&&!busy)void read()}}>
 <summary>Analytics & draft history</summary>
 {busy?<p role="status">Loading…</p>:report?<><h3>Last 30 days</h3>
 {report.traffic.length?report.traffic.map(t=><p key={t.page_}>{t.page_} · {t.views} views · {t.engaged} engaged</p>):<p>No recorded visits in this period.</p>}
 <h3>Saved versions</h3><p>Restoring creates a private draft. The public website stays unchanged.</p>
 {report.history.length?report.history.map(v=><button className={css.resume} key={v.revision} onClick={()=>{if(window.confirm("Restore version "+v.revision+" as a new draft?"))restore(v.data)}}>Restore v{v.revision} · {v.updated.slice(0,10)} · {v.data.name} ({v.data.ids.length})</button>):<p>Earlier versions will appear after your next save.</p>}</>:<button onClick={read}>Retry loading history</button>}
 </details>
}
export function Review({data,site,titles}:{data:Settings;site?:Websites[string];titles?:Record<string,string>}){
 const ids=visibleIds(data),profile=data.workspace?.profile??{},list=site?.items??[];
 const diff=(price:number)=>"$"+(price/100).toFixed(2);
 return <div className={css.review}><h3>Publication checklist</h3>
 <p>{ids.length} visible · {data.ids.length-ids.length} hidden · {data.country} · USD · Checkout off</p>
 <p>{profile.email?"Public contact · "+profile.email:"Catalogue only · No support email"} · {profile.returns?"Returns provided":"No returns policy"}</p>
 <p>{data.workspace?.studio?.searchable?"Search indexing requested":"Search indexing off"} · {data.workspace?.studio?.pages?.filter(p=>p.enabled).length??0} menu pages</p>
 {site&&<p>Published version {site.revision} · {list.length} items at publication</p>}
 {ids.map((id,i)=>{const old=list.find(r=>r.id===id);return <div key={id}><strong>{data.workspace?.items?.[id]?.title||titles?.[id]||old?.title||"Product "+(i+1)}</strong> <span>{old?diff(old.price):"New"} → {diff(data.prices[id])}</span></div>})}
 {list.filter(p=>!ids.includes(p.id)).map(p=><p key={p.id}>Remove from website · {p.title}</p>)}
 <small>Check your copy, photos and policies in the preview. Availability, delivery and margin are checked again on confirmation.</small></div>
}
