import {priceForMargin, type StoreProduct} from "./store-builder.ts";

export type Offer=Pick<StoreProduct,"id"|"title"|"image"|"category"|"goodsCents"|"handlingCents"> & {
  delivery:number|null;
  units?:number|null;
  warehouse?:{qc:boolean|null;ready:boolean;samples:boolean};
};
export type Market={country:string; postcode:string; name:string};
export type Selection={id:string; target:number; cost:number; price:number};
export type RequestPlan=Market & {theme?:import("./theme-bank.ts").Theme;request:string; selected:Selection[]; consent:boolean};
export type Created={handle:string;id:string;count:number};
export const feeBp=300;
export const validTarget=(x:number)=>Number.isInteger(x)&&x>=15&&x<=70;

export function calculate(item:Offer,target:number) {
  if(!validTarget(target)||item.delivery===null||item.delivery<=0||item.goodsCents<=0||
    ![item.goodsCents,item.handlingCents,item.delivery].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=99999999))return null;
  const cost=item.goodsCents+item.handlingCents+item.delivery;
  const price=priceForMargin(cost,feeBp,target*100);
  if(!price||price>99999999)return null;
  const fee=Math.ceil(price*feeBp/10000);
  return {cost,price,fee,profit:price-cost-fee};
}

// Calculate from fresh server quotes. Never accept prices or delivery costs from the browser.
export function validateSelection(rows:Offer[],items:Selection[]){
  if(!items.length||new Set(items.map(x=>x.id)).size!==items.length)return null;
  const byId=new Map(rows.map(row=>[row.id,row]));
  const result=[];
  for(const item of items){
    const row=byId.get(item.id);
    const calc=row&&calculate(row,item.target);
    if(!calc||calc.cost!==item.cost||calc.price!==item.price)return null;
    result.push({id:row!.id,price:calc.price});
  }
  return result;
}
