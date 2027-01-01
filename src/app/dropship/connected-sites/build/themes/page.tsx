"use client";
import {useEffect,useState} from "react";
import {themeRPC,BrandFields,mergeThemes,WindowShop} from "../ThemeBank";
import {bank,validTheme,type Theme} from "@/lib/theme-bank";
import css from "../Builder.module.css";

type Entry={draft:Theme;published:Theme|null};
const equal=(a:Theme|null|undefined,b:Theme)=>a&&Object.entries(b).every(([k,v])=>a[k as keyof Theme]===v);
export default function ThemeAdmin(){
 const [entries,load]=useState<Entry[]|null>(null),[value,set]=useState(bank[0]),[message,say]=useState("Checking admin access…"),[busy,wait]=useState(false);
 useEffect(()=>{themeRPC<Entry[]>("admin").then(r=>{load(r);say("")}).catch(()=>say("Admin access required. Check your sign-in and verification."))},[]);
 const list=mergeThemes((entries||[]).map(r=>r.draft));
 const row=entries?.find(r=>r.draft.id===value.id);
 async function save(op:"draft"|"publish"){
   if(!validTheme(value)){say("Use a name of 1–32 letters, digits, spaces or hyphens.");return}
   if(op==="publish"&&!confirm("Publish "+value.name+" to all merchants? Existing saved designs will stay unchanged."))return;
   wait(true);say("");
   try{load(await themeRPC<Entry[]>(op,undefined,value,value.id));say(op==="draft"?"Saved privately. Review the preview before publishing.":"Published in Theme Bank.")}
   catch{say("Unable to save. Reload and check the latest draft.")}finally{wait(false)}
 }
 return <main className={css.builder}>
  <a href="/dropship/connected-sites/build">← MCP AI Store Builder</a><h1>Theme Bank administration</h1>
  <p role="status">{message}</p>
  {entries&&<fieldset disabled={busy}><div className={css.grid}>
    <section className={css.panel}><h2>{value.name || "Untitled"}</h2>
      <WindowShop name="Your brand" theme={value} items={[]}/>
      <small>Free for every merchant once published. Changes apply to new selections only.</small>
    </section>
    <section className={css.panel}>
     <label>Edit theme<select value={value.id} onChange={e=>{set(list.find(t=>t.id===e.target.value)!);say("")}}>
       {!list.some(t=>t.id===value.id)&&<option value={value.id}>New draft</option>}
       {list.map(t=><option key={t.id} value={t.id}>{t.name} {entries.some(r=>r.draft.id===t.id&&!equal(r.published,t))?"· draft":""}</option>)}
     </select></label>
     <button onClick={()=>{set({...value,id:"new-"+crypto.randomUUID(),name:""});say("New theme based on this design.")}}>Add theme</button>
     <label>Name<input maxLength={32} value={value.name} onChange={e=>set({...value,name:e.target.value})}/></label>
     <label>Base layout<select value={value.base} onChange={e=>set({...value,base:e.target.value})}>{bank.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
     <BrandFields value={value} change={set}/>
     <button onClick={()=>save("draft")}>Save draft</button>
     <button className={css.primary} disabled={!equal(row?.draft,value)||!!equal(row?.published,value)} onClick={()=>save("publish")}>Publish theme</button>
    </section>
  </div></fieldset>}
 </main>
}
