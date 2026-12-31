import {readContent,readProductSeo,type ProductSeo,plain,type Content} from "./studio-content.ts";
import {readDesign,type Design} from "./store-design.ts";
/** Public storefront projection. No org identity, draft, internal product IDs or supplier costs. */
export type HostedItem = {options?:string[];gallery?:string[];compareAt?:number;seo?:ProductSeo;collections?:string[];index:number;title:string;description:string;category:string;image:string|null;priceCents:number;available:boolean};
export type HostedStore = {profile?:Record<string,string>;studio?:Content;design?:Design;name:string;headline:string;theme:"sea"|"rose"|"lime"|"clay";country:string;email:string;returns:string;products:HostedItem[];checkoutEnabled:false};
export const validHandle = (v:unknown): v is string => typeof v==="string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export const isHostedStorePath=(path:string)=>/^\/s\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\/sitemap\.xml|\/p\/(?:[1-9]|1[0-9]|20)|\/pages\/(?:about|faq|shipping|contact))?\/?$/i.test(path);
const str=(v:unknown,max:number)=>typeof v==="string"?v.slice(0,max):"";
const email=(v:unknown)=>{const s=str(v,200);return /^[^\s@<>?&#%]+@[^\s@<>?&#%]+\.[^\s@<>?&#%]+$/.test(s)?s:"";};
const image=(v:unknown):string|null=>{
  if(typeof v!=="string"||v.length>1500)return null;
  try { const u=new URL(v);return u.protocol==="https:" && ["qrawnqpxvtjmgncxmffu.supabase.co","ydbxqrizjxpduqbgnwxg.supabase.co"].includes(u.hostname) && /^\/storage\/v1\/object\/public\/dropship-media\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp|avif)$/.test(u.pathname) && !u.username && !u.password && !u.search && !u.hash ?u.href:null; } catch {return null;}
};
export function readHostedStore(value:unknown,catalogueOnly=false):HostedStore|null{
  if(!value||typeof value!=="object")return null;
  const v=value as Record<string,unknown>;
  if(!str(v.name,60)||!["sea","rose","lime","clay"].includes(String(v.theme))||!/^[A-Z]{2}$/.test(String(v.country))||!Array.isArray(v.products)||v.products.length<1||v.products.length>20||v.checkoutEnabled!==false)return null;
  const products:HostedItem[]=[];
  for(const row of v.products){
    if(!row||typeof row!=="object"||!Number.isInteger(row.index)||row.index!==products.length+1||!Number.isSafeInteger(row.priceCents)||row.priceCents<=0||row.priceCents>999999999||!str(row.title,255)||typeof row.available!=="boolean")return null;
    const seo=readProductSeo(row.seo);
    const gallery:string[]=Array.isArray(row.gallery)?row.gallery.map(image).filter(Boolean).slice(0,12):[];
    products.push({...(Array.isArray(row.options)?{options:row.options.filter((s:unknown)=>plain(s,80)).slice(0,100)}:{}),...(gallery.length?{gallery}:{}),...(Number.isSafeInteger(row.compareAt)&&row.compareAt>row.priceCents&&row.compareAt<1000000000?{compareAt:row.compareAt}:{}),...(seo?{seo}:{}),collections:Array.isArray(row.collections)?row.collections.filter((x:unknown)=>plain(x,48)).slice(0,8):[],index:row.index,title:str(row.title,255),description:str(row.description,20000),category:str(row.category,140),image:image(row.image),priceCents:row.priceCents,available:row.available});
  }
  const contact=email(v.email);if(!catalogueOnly&&(!contact||!str(v.returns,1000)))return null;
  const studio=readContent(v.studio);
  if(studio?.pages) studio.pages=studio.pages.filter(p=>p.enabled);
  const profile:Record<string,string>={};
  if(catalogueOnly&&v.profile&&typeof v.profile==="object"){
    for(const key of ["business","phone","whatsapp","address","hours","social","instagram","facebook","privacy","terms","shipping","announcement","language","customPage","customTitle","zone","description","rate","currency"]){
      const field=(v.profile as Record<string,unknown>)[key];if(typeof field==="string")profile[key]=str(field,3000);
    }
  }
  return {...(Object.keys(profile).length?{profile}:{}),studio,design:readDesign(v.design),name:str(v.name,60),headline:str(v.headline,80),theme:v.theme as HostedStore["theme"],country:String(v.country),email:contact,returns:str(v.returns,1000),products,checkoutEnabled:false};
}
export const storefrontThemes={sea:{bg:"#eef5f6",ink:"#173d4b",accent:"#235d6b"},rose:{bg:"#faf0f2",ink:"#5c2639",accent:"#8e465d"},lime:{bg:"#f2f5e9",ink:"#364a2b",accent:"#526e35"},clay:{bg:"#faf1e7",ink:"#5e3b2b",accent:"#85553e"}} as const;
export const money=(cents:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);
export function countryLabel(code:string){try{return new Intl.DisplayNames(["en"],{type:"region"}).of(code)??code;}catch{return code;}}

