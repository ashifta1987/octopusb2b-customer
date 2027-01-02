import {priceForMargin, type StoreProduct} from "./store-builder.ts";

export type Offer=Pick<StoreProduct,"id"|"title"|"image"|"category"|"goodsCents"|"handlingCents"> & {
  delivery:number|null;
  units?:number|null;
  warehouse?:{qc:boolean|null;ready:boolean;samples:boolean};
};
export type Market={country:string; postcode:string; name:string};
export type Selection={id:string; target:number|null; cost:number; price:number};
export type RequestPlan=Market & {theme?:import("./theme-bank.ts").Theme;request:string; selected:Selection[]; consent:boolean};
export type Created={handle:string;id:string;count:number};
export const feeBp=300;
export const validTarget=(x:number)=>Number.isInteger(x)&&x>=15&&x<=70;

function deliveredCost(item:Offer) {
  if(item.delivery===null||item.delivery<=0||item.goodsCents<=0||
    ![item.goodsCents,item.handlingCents,item.delivery].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=99999999))return null;
  return item.goodsCents+item.handlingCents+item.delivery;
}

export function calculate(item:Offer,target:number) {
  const cost=deliveredCost(item);
  if(!cost||!validTarget(target))return null;
  const price=priceForMargin(cost,feeBp,target*100);
  if(!price||price>99999999)return null;
  const fee=Math.ceil(price*feeBp/10000);
  return {cost,price,fee,profit:price-cost-fee};
}

// A null target means the merchant chose exact cents, independent of the displayed percentage.
function exactPrice(item:Offer,price:number){
  const cost=deliveredCost(item);
  if(!cost||!Number.isSafeInteger(price)||price<=0||price>99999999)return null;
  const fee=Math.ceil(price*feeBp/10000);
  const profit=price-cost-fee;
  if(profit*100<15*price||profit*100>70*price)return null;
  return {cost,price,fee,profit};
}

export type PriceInput=string|{retail:string};
export function quoteInput(item:Offer,input:PriceInput){
  if(typeof input==="string")return calculate(item,Number(input));
  const match=/^(\d{1,6})(?:[.,](\d{0,2}))?$/.exec(input.retail);
  if(!match)return null;
  return exactPrice(item,Number(match[1])*100+Number((match[2]??"").padEnd(2,"0")));
}

// Recheck cost and eligibility against fresh server quotes in both modes.
export function validateSelection(rows:Offer[],items:Selection[]){
  if(!items.length||new Set(items.map(x=>x.id)).size!==items.length)return null;
  const byId=new Map(rows.map(row=>[row.id,row]));
  const result=[];
  for(const item of items){
    const row=byId.get(item.id);
    const calc=row&&(item.target===null?exactPrice(row,item.price):calculate(row,item.target));
    if(!calc||calc.cost!==item.cost||calc.price!==item.price)return null;
    result.push({id:row!.id,price:calc.price});
  }
  return result;
}
