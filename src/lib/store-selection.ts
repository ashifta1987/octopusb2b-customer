import type { Draft } from "./store-builder";
export type Listing = {id:string; title:string; priceCents:number};
export type Published = {country:string; items:Listing[]};
export function publication(raw:unknown):Published {
  if(raw==null) return {country:"",items:[]};
  const value=raw as {country:string;products:Listing[]};
  if(!Array.isArray(value.products)||typeof value.country!=="string") throw Error("Invalid publication");
  const seen=new Set<string>();
  const items=value.products.map(({id,title,priceCents})=>{
    if(!id||typeof id!=="string"||seen.has(id)||typeof title!=="string"||!Number.isSafeInteger(priceCents)||priceCents<=0) throw Error("Invalid listing");
    seen.add(id);
    return {id,title,priceCents};
  });
  return {country:value.country,items};
}
export function selectionDiff(live:Published,draft:Pick<Draft,"productIds"|"prices">){
  const ids=new Set(draft.productIds);
  const before=new Set(live.items.map(p=>p.id));
  const retained=live.items.filter(p=>ids.has(p.id));
  return {
    removed:live.items.filter(p=>!ids.has(p.id)),
    added:draft.productIds.filter(id=>!before.has(id)),
    changed:retained.filter(p=>p.priceCents!==draft.prices[p.id]),
    reordered:retained.some((p,i)=>p.id!==draft.productIds.filter(id=>before.has(id))[i]),
  };
}
export function restoreSelection(live:Published,country:string,eligible:Set<string>){
  if(live.country!==country||!live.items.length||live.items.length>20||live.items.some(p=>!eligible.has(p.id)))return null;
  return {productIds:live.items.map(p=>p.id),prices:Object.fromEntries(live.items.map(p=>[p.id,p.priceCents])) as Record<string,number>};
}
