"use client";
import {useEffect,useLayoutEffect,useRef,useState,type CSSProperties} from "react";
import {createClient} from "@/lib/supabase/client";
import {bank,juniper,preset,validTheme,fonts,suggest,type Theme,type Sample} from "@/lib/theme-bank";
import {ink} from "@/lib/store-design";
import type {LinkChoice} from "@/lib/juniper";
import PaidThemes from "./PaidThemes";
import css from "./Builder.module.css";

export async function themeRPC<T>(op:string,target?:string,recipe?:Theme,slug_id?:string){
 const client=createClient() as unknown as {rpc:(fn:string,args:object)=>Promise<{data:T;error:unknown}>};
 const r=await client.rpc("ds_theme_bank",{op,target:target??null,recipe:recipe??null,slug_id:slug_id??null});
 if(r.error)throw Error("Theme unavailable");
 return r.data;
}
type Library={themes:Theme[];stars:string[];recent:string[]};
const moods=Array.from(new Set(bank.map(t=>preset(t).mood)));
export function mergeThemes(extra:Theme[]){
 return [...new Map([...bank,...extra.filter(validTheme)].map(t=>[t.id,t])).values()];
}
export function WindowShop({theme:t,items,name,mini=false,mobile=false,page="Home"}:{
 theme:Theme;items:Sample[];name:string;mini?:boolean;mobile?:boolean;page?:string
}){
 const p=preset(t),price=(s:Sample)=>s.priceCents?"$"+(s.priceCents/100).toFixed(2):"Price pending";
 const picture=(s?:Sample)=>s?.image?<img alt="" src={s.image} loading="lazy" referrerPolicy="no-referrer"/>:<span className={css.monogram}>{s?.title.slice(0,1)||t.name[0]}</span>;
 const radius=p.frame==="square"?0:p.frame==="pill"?"30px":"10px";
 const style={"--sheet":t.paper,"--letter":ink(t.paper),"--pop":t.accent,"--on":ink(t.accent),
  "--round":radius,"--type":{serif:"Georgia,serif",sans:"Arial,sans-serif",display:"Impact,Arial Black,sans-serif",mono:"monospace"}[t.font],
  "--cols":mobile?2:p.columns} as CSSProperties;
 const first=items[0];
 return <div className={css.shop} style={style} data-mini={mini} data-phone={mobile} data-layout={p.layout}>
  <div className={css.mast}><b>{t.logo?<img alt="" src={t.logo}/>:t.mark&&<i>{t.mark}</i>}{name}</b><span>Shop　 Bag</span></div>
  {page==="Home"&&<div className={css.hero} data-art={p.art}>
    <div><strong>{first?.category||p.mood}</strong><em>Shop collection →</em></div>{picture(first)}
  </div>}
  {!mini&&page==="Home"&&<div className={css.shelf}>{items.slice(0,8).map((x,i)=><div key={i}>{picture(x)}<strong>{x.title}</strong>{price(x)}</div>)}</div>}
  {!mini&&page!=="Home"&&<div className={css.detail}>
    <b>{page==="Checkout"?"Demo checkout":page}</b>
    {first&&<div>{picture(first)}<div><strong>{first.title}</strong>{price(first)}
    {page==="Product"&&<em>Add to cart</em>}</div></div>}
    {page==="Checkout"&&<span>Contact　 /　 Delivery　 /　 Review</span>}
    {page!=="Product"&&<em>{page==="Cart"?"Review bag":"Payment simulation only"}</em>}
  </div>}
  {!mini&&!first&&<div className={css.detail}>No visible products to preview.</div>}
 </div>
}

export function BrandFields({value:t,change}:{value:Theme;change:(t:Theme)=>void}){
 return <div className={css.tint}>
  <label>Background<input type="color" value={t.paper} onChange={e=>change({...t,paper:e.target.value})}/></label>
  <label>Accent<input type="color" value={t.accent} onChange={e=>change({...t,accent:e.target.value})}/></label>
  <label>Headings<select value={t.font} onChange={e=>change({...t,font:e.target.value as Theme["font"]})}>{fonts.map(f=><option key={f}>{f}</option>)}</select></label>
 </div>
}

// Decode locally and keep only a re-encoded miniature or two colours.
async function sampleImage(file:File,logo:boolean){
 if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>5000000)throw Error();
 const img=await createImageBitmap(file);
 try{
   const c=document.createElement("canvas"),s=Math.min(1,(logo?96:48)/Math.max(img.width,img.height));
   c.width=Math.max(1,Math.round(img.width*s));c.height=Math.max(1,Math.round(img.height*s));
   const ctx=c.getContext("2d")!;ctx.drawImage(img,0,0,c.width,c.height);
   if(logo)return {logo:c.toDataURL("image/png")};
   const pixels=ctx.getImageData(0,0,c.width,c.height).data,hist=new Map<number,number>();
   for(let i=0;i<pixels.length;i+=4){
     if(pixels[i+3]<128)continue;
     const key=(pixels[i]>>4)*256+(pixels[i+1]>>4)*16+(pixels[i+2]>>4);
     hist.set(key,(hist.get(key)||0)+1);
   }
   const bins=[...hist.keys()].sort((a,b)=>hist.get(b)!-hist.get(a)!);
   const rgb=(n:number)=>[n>>8,(n>>4)&15,n&15];
   const hex=(n:number)=>"#"+rgb(n).map(v=>(v*17).toString(16).padStart(2,"0")).join("");
   const accent=bins.find(n=>rgb(n).some((v,i)=>Math.abs(v-rgb(bins[0])[i])>4));
   if(accent===undefined)throw Error();
   return {paper:hex(bins[0]),accent:hex(accent)};
 }finally{img.close()}
}

export function ThemeBank({value,items,name,onApply,links,connected,offline=false,editing=false,inline=false}:{
 links?:LinkChoice[];connected?:LinkChoice;value:Theme;items:Sample[];name:string;onApply:(v:Theme)=>Promise<void>;offline?:boolean;editing?:boolean;inline?:boolean
}){
 const dialog=useRef<HTMLDialogElement>(null);
 const embedded=useRef<HTMLElement>(null);
 const [draft,set]=useState(value),[lib,library]=useState<Library>({themes:[],stars:[],recent:[]});
 const [filter,show]=useState("All"),[term,search]=useState(""),[mobile,phone]=useState(false),[page,view]=useState("Home");
 const [busy,wait]=useState(inline&&!offline),[message,say]=useState(""),[active,open]=useState(false);
 const [paid,setPaid]=useState(value.id===juniper.id);
 const [mode,configure]=useState(false);
 // Reset after React has mounted the new panel, including on a second open.
 useLayoutEffect(()=>{
   if(active)dialog.current?.scrollTo({top:0,left:0,behavior:"instant"});
   if(inline&&embedded.current&&embedded.current.getBoundingClientRect().top<0){
     embedded.current.scrollIntoView({block:"start"});
   }
 },[active,mode,paid,inline]);
 const best=suggest(items);
 const all=mergeThemes(lib.themes);
 const visible=all.filter(t=>{
   const p=preset(t);
   return (filter==="All"||filter===p.mood||(filter==="Recommended"&&p.mood===best)||
    (filter==="Favourites"&&lib.stars.includes(t.id))||(filter==="Recent"&&lib.recent.includes(t.id)))&&
    [t.name,p.layout,p.mood,t.font,t.accent].join(" ").toLowerCase().includes(term.trim().toLowerCase());
 }).sort((a,b)=>filter==="Recent"?lib.recent.indexOf(a.id)-lib.recent.indexOf(b.id):Number(preset(b).mood===best)-Number(preset(a).mood===best));
 useEffect(()=>{
   if(!inline||offline)return;
   let live=true;
   themeRPC<Library>("library").then(r=>{
     if(!r?.themes)throw Error();
     if(live)library(r)
   }).catch(()=>{if(live)say("Saved favourites and additional designs are unavailable. The built-in themes still work.")})
     .finally(()=>{if(live)wait(false)});
   return ()=>{live=false};
 },[inline,offline]);
 async function launch(){
   set(value);say("");setPaid(value.id===juniper.id);open(true);configure(false);show("All");search("");view("Home");
   dialog.current?.showModal();
   if(!offline){
     wait(true);
     try{const r=await themeRPC<Library>("library");if(!r?.themes)throw Error();library(r)}
     catch{say("Saved favourites and additional designs are unavailable. The built-in themes still work.")}
     finally{wait(false)}
   }
 }
 async function star(id:string){
   const saved=lib.stars.includes(id);
   wait(true);say("");
   try{
    if(!offline)await themeRPC(saved?"unstar":"star",undefined,undefined,id);
    library({...lib,stars:saved?lib.stars.filter(s=>s!==id):[...lib.stars,id]});
   }catch{say("Could not update favourites. Please retry.")}finally{wait(false)}
 }
 async function apply(selected:Theme){
   if(!validTheme(selected)){say("Use up to six letters or numbers for the monogram.");return}
   wait(true);say("");
   try{
     await onApply(selected);library({...lib,recent:[selected.id,...lib.recent.filter(s=>s!==selected.id)]});
     dialog.current?.close();
   }catch{say("Save could not be confirmed. Reopen the website to check before retrying.")}
   finally{wait(false)}
 }
 async function upload(file:File|undefined,logo:boolean){
   if(!file)return;
   wait(true);say("");
   try{set({...draft,...await sampleImage(file,logo)});say(logo?"Logo added to your preview.":"Colours sampled locally. The reference stays on this device.")}
   catch{say("Choose a PNG, JPEG or WebP under 5 MB. References need two distinct colours.")}
   finally{wait(false)}
 }
 function switchView(v:boolean){configure(v)}
 const content=<fieldset disabled={busy}>
    {!inline&&<div className={css.row}><div><h2>Theme Bank</h2><small>{paid?"Paid themes":all.length+" free designs"} · {name}</small></div>
      <button type="button" onClick={()=>dialog.current?.close()}>Cancel</button></div>}
    {message&&<p role="status" className={css.note}>{message}</p>}
    {!mode&&<div className={css.tiers} role="group" aria-label="Theme access">
      <button type="button" aria-pressed={!paid} onClick={()=>setPaid(false)}>Free themes ({all.length})</button>
      <button type="button" aria-pressed={paid} onClick={()=>setPaid(true)}>Paid themes</button>
    </div>}
    {paid?<PaidThemes editing={editing} onUse={()=>apply(juniper)} links={links} connected={connected} name={name} items={items} offline={offline}/>:!mode?<><div className={css.filters}>
     <input type="search" aria-label="Search themes" placeholder="Search themes, layouts or fonts" value={term} onChange={e=>search(e.target.value)}/>
     <select aria-label="Theme category" value={filter} onChange={e=>show(e.target.value)}>
      {["All","Recommended","Favourites","Recent",...moods].map(m=><option key={m}>{m}</option>)}
     </select></div>
     <div className={css.row}><small>{items.length?"Recommended for your products · "+best:"Browse all themes"} · {visible.length} shown</small>
      <button type="button" onClick={()=>switchView(true)}>Customize {draft.name} →</button></div>
     <div className={css.tiles}>
      {visible.map(t=><div className={css.tile} key={t.id} data-active={draft.id===t.id}>
       <button type="button" aria-label={"Preview "+t.name} onClick={()=>{set({...t,mark:draft.mark,logo:draft.logo});switchView(true)}}>
        <WindowShop name={name} items={items} theme={t} mini/>
        <span>{t.name}<small>{preset(t).mood} · Free</small></span>
       </button>
       <button type="button" aria-label={"Favourite "+t.name} aria-pressed={lib.stars.includes(t.id)} onClick={()=>star(t.id)}>{lib.stars.includes(t.id)?"★":"☆"}</button>
      </div>)}
     </div>
     {!visible.length&&<p>No designs in this view. Try All or clear your search.</p>}
    </>:<>
     <div className={css.row}><button type="button" onClick={()=>switchView(false)}>← All themes</button><h3>{draft.name} · Free</h3>
      <div className={css.buttons}>{["Desktop","Mobile"].map(d=><button key={d} type="button" aria-pressed={mobile===(d==="Mobile")} onClick={()=>phone(d==="Mobile")}>{d}</button>)}</div></div>
     <div className={css.studio}>
      <div><div className={css.buttons}>{["Home","Product","Cart","Checkout"].map(s=><button type="button" key={s} aria-pressed={page===s} onClick={()=>view(s)}>{s}</button>)}</div>
       <div className={css.stage}><WindowShop name={name} items={items} theme={draft} mobile={mobile} page={page}/></div>
       <small>Design preview · Up to eight products. Cart and checkout are illustrative.</small></div>
      <div className={css.brand}>
       <BrandFields value={draft} change={set}/>
       <label>Monogram<input maxLength={6} value={draft.mark} placeholder="e.g. AB" onChange={e=>set({...draft,mark:e.target.value})}/></label>
       <label>Logo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{void upload(e.target.files?.[0],true);e.target.value=""}}/></label>
       {draft.logo&&<button type="button" onClick={()=>set({...draft,logo:""})}>Remove logo</button>}
       <label>Match a screenshot’s colours<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{void upload(e.target.files?.[0],false);e.target.value=""}}/></label>
       <small>The screenshot stays here. Your saved theme, logo and monogram are shared with anyone who has the public link.</small>
       <button type="button" className={css.primary} onClick={()=>apply(draft)}>{editing?"Save theme & update prompt":"Use this theme"}</button>
      </div>
     </div>
    </>}
   </fieldset>;
 if(inline)return <section ref={embedded} className={css.bank+" "+css.embedded} aria-label="Theme Bank">{content}</section>;
 return <>
  <button className={css.launch} type="button" onClick={launch}>
   <span style={{background:value.paper,color:ink(value.paper),borderBottom:"5px solid "+value.accent}}>Aa</span>
   <span>{editing?"Change theme":"Choose theme"} · {value.name}<small>Theme Bank · 50 free designs + paid themes</small></span>→
  </button>
  <dialog ref={dialog} className={css.bank} aria-label="Theme Bank" onKeyDown={e=>{if(e.key==="Enter"&&e.target instanceof HTMLInputElement&&["search","text"].includes(e.target.type))e.preventDefault()}} onClose={()=>open(false)} onCancel={e=>{if(busy)e.preventDefault()}}>
   {active&&content}

  </dialog>
 </>
}

export function SavedTheme({site,children}:{site:string;children:(t:Theme|null)=>React.ReactNode}){
 const [saved,set]=useState<Theme|null|undefined>(),[failed,fail]=useState(false);
 useEffect(()=>{let live=true;
   themeRPC<Theme|null>("read",site).then(t=>{if(t!==null&&!validTheme(t))throw Error();if(live)set(t)})
    .catch(()=>{if(live)fail(true)});
   return ()=>{live=false};
 },[site]);
 return failed?<p role="alert">Unable to load this design. Reload to try again.</p>:saved===undefined?<p>Loading design…</p>:children(saved);
}
