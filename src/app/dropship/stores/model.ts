export type Settings={name:string;country:string;postcode:string;target:number;ids:string[];prices:Record<string,number>;brief:string;preset:string;headline:string};
export type Project={id:string;revision:number;data:Settings;updated:string};
export const blank:Settings={name:"",country:"",postcode:"",target:30,ids:[],prices:{},brief:"",preset:"harbour",headline:""};
export function copyMarket(source:Settings):Settings{return {...source,name:(source.name.slice(0,52)+" copy"),country:"",postcode:"",ids:[...source.ids],prices:{}}}
export function selection(d:Settings,ids:string[]):Settings{
 return {...d,ids,prices:Object.fromEntries(Object.entries(d.prices).filter(([id])=>ids.includes(id)))};
}
export function cents(value:string){
 const v=value.trim();
 if(!/^\d{1,7}(\.\d{1,2})?$/.test(v))return 0;
 return Math.round(Number(v)*100);
}

export type Websites=Record<string,{handle:string;revision:number}>;
export type Addresses=Record<string,{name:string|null;domain:string|null;challenge:string|null}>;
