export type Settings={workspace?:Workspace;name:string;country:string;postcode:string;target:number;ids:string[];prices:Record<string,number>;brief:string;preset:string;headline:string};
export type Project={id:string;revision:number;data:Settings;updated:string};
export const blank:Settings={name:"",country:"",postcode:"",target:30,ids:[],prices:{},brief:"",preset:"harbour",headline:""};
export function copyMarket(source:Settings):Settings{return {...source,name:(source.name.slice(0,52)+" copy"),country:"",postcode:"",ids:[...source.ids],prices:{},workspace:{...source.workspace,archived:false,quoted:{},items:Object.fromEntries(Object.entries(source.workspace?.items??{}).map(([k,v])=>[k,{...v,compareAt:undefined}]))}}}
export function selection(d:Settings,ids:string[]):Settings{
 return {...d,ids,prices:Object.fromEntries(Object.entries(d.prices).filter(([id])=>ids.includes(id)))};
}
export function cents(value:string){
 const v=value.trim();
 if(!/^\d{1,7}(\.\d{1,2})?$/.test(v))return 0;
 return Math.round(Number(v)*100);
}

export type Websites=Record<string,{handle:string;revision:number;publishedAt?:string;items?:{id:string;title:string;price:number;image?:string}[]}>;
export type Addresses=Record<string,{name:string|null;domain:string|null;challenge:string|null}>;


import type { Design } from "@/lib/store-design";
import type { StudioContent } from "@/lib/studio-content";
export type Listing={excluded?:string[];title?:string;hidden?:boolean;cover?:string;compareAt?:number;target?:number};
export type Workspace={
 design?:Design;studio?:StudioContent;profile?:Record<string,string>;items?:Record<string,Listing>;
 archived?:boolean;fee?:number;ad?:number;tax?:number;round?:string;minimum?:number;quoted?:Record<string,number>
};
export type Report={history:Pick<Project,"revision"|"updated"|"data">[];traffic:{page_:string;views:number;engaged:number}[]};
export function visibleIds(data:Settings){return data.ids.filter(id=>!data.workspace?.items?.[id]?.hidden)}
export function feeBp(data:Settings){return Math.round((data.workspace?.fee??3)*100)}
export function issues(data:Settings){
 const w=data.workspace??{},profile=w.profile??{};
 if(profile.currency&&profile.currency!=="USD"&&(!(Number(profile.rate)>0)||!Number.isFinite(Number(profile.rate))||Number(profile.rate)>1000000))return "Enter a positive exchange rate for the additional display currency.";
 if(profile.email&&!/^[^\s@<>?&#%]+@[^\s@<>?&#%]+\.[^\s@<>?&#%]+$/.test(profile.email))return "Check the public support email.";
 for(const key of ["social","instagram","facebook"])if(profile[key]){
  try{const link=new URL(profile[key]);if(link.protocol!=="https:"||link.username||link.password)throw Error()}catch{return "Use a complete https:// address for each social link."}
 }
 if(profile.whatsapp&&!/^\+?[0-9]{7,15}$/.test(profile.whatsapp))return "Include a country code and digits only for WhatsApp.";
 if(Object.values(profile).some(v=>typeof v!=="string"||v.length>3000||/[<>]/.test(v)))return "Use plain text without angle brackets in business details.";
 if(![w.fee??3,w.tax??0].every(n=>Number.isFinite(n)&&n>=0&&n<=20)||!Number.isInteger(w.minimum??15)||(w.minimum??15)<15||(w.minimum??15)>70||!Number.isFinite(w.ad??0)||(w.ad??0)<0||(w.ad??0)>10000)return "Check your fee, reserve and minimum margin.";
 for(const id of data.ids){
  const item=w.items?.[id];
  if(item?.target&&(!Number.isInteger(item.target)||item.target<15||item.target>70))return "Use a product margin between 15% and 70%.";
  if(item?.title&&(item.title.length>160||/[<>]/.test(item.title)))return "Use a plain product name of up to 160 characters.";
  if(item?.compareAt&&(!Number.isSafeInteger(item.compareAt)||item.compareAt<=(data.prices[id]||0)))return "The original price must be higher than the selling price.";
 }
 return "";
}

export function shortlist(items:{id:string;title:string;category:string;cost:number|null;days:number|null}[],brief:string,excluded:string[],limit:number){
 const terms=[...new Set(brief.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(t=>t.length>2))];
 const score=(item:typeof items[number])=>terms.filter(t=>(item.title+" "+item.category).toLowerCase().includes(t)).length;
 const rank=items.filter(p=>p.cost!=null&&!excluded.includes(p.id)).sort((a,b)=>
 score(b)-score(a)||(a.days??Infinity)-(b.days??Infinity)||a.cost!-b.cost!||a.id.localeCompare(b.id));
 return rank.slice(0,Math.max(0,Math.min(20-excluded.length,limit))).map(x=>x.id);
}
