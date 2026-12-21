"use client";

import {useEffect,useId,useRef,useState,type ComponentProps} from "react";
import {regionLabel} from "@/lib/address-policy";
type Town=[string,string,string];
type Directory={regions:string[];cities:Town[]};
const empty:Directory={regions:[],cities:[]};
// Local names and common variants remain available even without a network.
const emirates:Record<string,string[]>={
 "Abu Dhabi":["Abu Dhabi","Al Ain","Madinat Zayed","Ruwais","Liwa","Ghayathi","Al Mirfa","Al Sila"],
 "Ajman":["Ajman","Masfout","Manama"],
 "Dubai":["Dubai","Hatta","Jebel Ali"],
 "Fujairah":["Fujairah","Dibba Al Fujairah","Al Badiyah","Mirbah","Qidfa"],
 "Ras Al Khaimah":["Ras Al Khaimah","Al Rams","Al Jazirah Al Hamra","Khatt"],
 "Sharjah":["Sharjah","Khor Fakkan","Kalba","Al Dhaid","Dibba Al Hisn","Al Madam","Mleiha"],
 "Umm Al Quwain":["Umm Al Quwain","Falaj Al Mualla"]
};
const aliases:Record<string,string>={
 "Abu Dhabi":"Abudhabi أبوظبي أبو ظبي","Al Ain":"Alain العين","Dubai":"DXB دبي","Ajman":"عجمان",
 "Sharjah":"الشارقة","Ras Al Khaimah":"RAK رأس الخيمة","Umm Al Quwain":"UAQ أم القيوين",
 "Fujairah":"الفجيرة","Khor Fakkan":"Khorfakkan خورفكان","Jebel Ali":"Jabal Ali جبل علي","Hatta":"حتا"
};
const uae:Directory={regions:Object.keys(emirates),cities:Object.entries(emirates).flatMap(([region,cities])=>cities.map((city):Town=>[city,region,aliases[city]??""]))};
const cache=new Map<string,Promise<Directory>>();
function load(country:string){
 const prior=cache.get(country);
 if(prior)return prior;
 if(cache.size>=10)cache.delete([...cache.keys()][0]);
 const job=fetch("/api/locations?country="+country,{credentials:"omit"}).then(async response=>{
   if(!response.ok)throw Error("Unavailable");
   const result=await response.json();
   if(!Array.isArray(result.regions)||!Array.isArray(result.cities))throw Error("Unavailable");
   return result as Directory;
 }).catch(()=>{cache.delete(country);return empty});
 cache.set(country,job);
 return job;
}
function fold(text:string){
 return text.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/[\s‘’'.-]/g,"");
}
type Props=Omit<ComponentProps<"input">,"value"|"onChange"|"list"|"ref">&{
 country:string;kind:"city"|"region";city:string;region:string;
 change:(city:string,region:string)=>void;
};
export function PlaceInput({country:raw,kind,city,region,change,...props}:Props){
 const country=raw.trim().toUpperCase();
 const isCity=kind==="city";
 const value=isCity?city:region;
 const id=useId();
 const list=useRef<HTMLSpanElement>(null);
 const [open,setOpen]=useState(false);
 const [active,setActive]=useState(-1);
 const [result,setResult]=useState<{country:string;data:Directory}>();
 const local=country==="AE";
 useEffect(()=>{
  if(!open||local||!(/^[A-Z]{2}$/).test(country))return;
  let current=true;
  load(country).then(data=>{if(current)setResult({country,data})});
  return ()=>{current=false};
 },[country,open,local]);
 const data=local?uae:result?.country===country?result.data:empty;
 const q=fold(value);
 const options:Town[]=[];
 if(open){
  const filter=fold(region);
  const restrict=isCity&&filter&&data.regions.some(s=>fold(s)===filter);
  const rows=isCity?data.cities:data.regions.map((s):Town=>[s,"",local?aliases[s]??"": ""]);
  const seen=new Set<string>();
  for(const row of rows){
   const [name,parent,alias]=row;
   if(restrict&&fold(parent)!==filter)continue;
   if(q&&!fold(name).includes(q)&&!fold(alias).includes(q))continue;
   const token=name+"|"+parent;
   if(seen.has(token))continue;
   seen.add(token);
   options.push(row);
   if(options.length===40)break;
  }
 }
 function choose([name,parent]:Town){
  if(isCity)change(name,parent||region);
  else {
   const known=data.cities.filter(([n])=>fold(n)===fold(city));
   change(known.length&&!known.some(([,r])=>r===name)?"":city,name);
  }
  setOpen(false);setActive(-1);
 }
 // An already completed city must not cover checkout actions on small screens.
 const exact=isCity&&options.length===1&&value===options[0][0]&&region===options[0][1];
 const shown=open&&!!options.length&&!exact;
 return <span style={{position:"relative",display:"block",minWidth:0,width:"100%"}}>
  <input type="text" role="combobox" aria-autocomplete="list" aria-expanded={shown} aria-controls={shown?id:undefined}
   aria-activedescendant={shown&&options[active]?id+"-"+active:undefined}
   autoComplete={isCity?"address-level2":"address-level1"} placeholder={isCity?"Search or enter city":"Search or enter "+regionLabel(country).toLowerCase()}
   {...props} value={value} onFocus={()=>{setOpen(true);setActive(-1)}} onClick={()=>setOpen(true)}
   onBlur={()=>{setOpen(false);setActive(-1)}} onChange={e=>{
    const v=e.target.value;
    if(isCity)change(v,region);else change(city,v);
    setActive(-1);setOpen(true);
   }} onKeyDown={e=>{
    if(e.nativeEvent.isComposing)return;
    if(e.key==="Escape"&&open){e.preventDefault();e.stopPropagation();setOpen(false);return}
    if(e.key==="Enter"&&shown&&options[active]){e.preventDefault();choose(options[active]);return}
    if(e.key!=="ArrowDown"&&e.key!=="ArrowUp")return;
    e.preventDefault();setOpen(true);
    if(!options.length)return;
    const next=e.key==="ArrowDown"?(active+1)%options.length:active<=0?options.length-1:active-1;
    setActive(next);list.current?.children[next]?.scrollIntoView({block:"nearest"});
   }}/>
  {shown&&<span id={id} ref={list} role="listbox" aria-label={isCity?"City choices":"Region choices"}
   style={{position:"absolute",top:"100%",left:0,right:0,zIndex:80,maxHeight:"min(230px,32vh)",overflowY:"auto",overscrollBehavior:"contain",background:"white",border:"1px solid #cbd5e1",borderRadius:9,boxShadow:"0 8px 24px #10244620",textAlign:"left",color:"#13254a",fontSize:14,fontWeight:500,lineHeight:1.4}}>
   {options.map(([name,parent],i)=><span key={name+"|"+parent} id={id+"-"+i} role="option" aria-selected={active===i}
    style={{display:"block",padding:"11px 12px",minHeight:44,cursor:"pointer",overflowWrap:"anywhere",background:active===i?"#eaf2ff":"white"}}
    onMouseEnter={()=>setActive(i)} onMouseDown={e=>e.preventDefault()} onClick={e=>{e.preventDefault();choose(options[i])}}>
    {name}{parent&&<span style={{display:"block",fontSize:12,color:"#52657a"}}>{parent}</span>}
   </span>)}
   {!local&&<span role="presentation" style={{display:"block",padding:"6px 12px",fontSize:11,color:"#52657a"}}>GeoNames · CC BY 4.0</span>}
  </span>}
 </span>
}
export function AreaFields({country,city,region,change,style}:{country:string;city:string;region:string;change:Props["change"];style?:string}){
 const common={country,city,region,change,className:style};
 return <><label>{regionLabel(country)}<PlaceInput {...common} kind="region"/></label>
 <label>City<PlaceInput {...common} kind="city"/></label></>
}
