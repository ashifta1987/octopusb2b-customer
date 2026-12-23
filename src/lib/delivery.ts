import { internationalPhone } from "@/app/verification/phone";
import { destinations, needsPostcode, validPostcode } from "./shipping-parcel";

export type Delivery = Record<"name"|"phone"|"line1"|"line2"|"city"|"region"|"country"|"postalCode",string>;
export type Book = { personal?:boolean; entries: Delivery[]; name:string; phone:string };
export const requiresPostal = (c:string) => needsPostcode(c) || ["CA","US","IN","GB","BR","DE","FR","IT","ES","JP","CN","NZ","NL","PK","BD","SG","SA"].includes(c);
export function deliveryPostal(c:string, raw:string) {
  const p=raw.trim();
  if (!p) return !requiresPostal(c);
  if (c==="US") return /^\d{5}(-\d{4})?$/.test(p);
  if (c==="CA") return /^[ABCEGHJKLMNPRSTVXY]\d[ABCEGHJKLMNPRSTVWXYZ] ?\d[ABCEGHJKLMNPRSTVWXYZ]\d$/i.test(p);
  if (c==="IN") return /^[1-9]\d{5}$/.test(p);
  return validPostcode(c,p);
}
export function complete(a:Delivery) {
  return destinations.includes(a.country) && !!(a.name.trim() && a.line1.trim() && a.city.trim()
    && internationalPhone(a.country,a.phone)) && deliveryPostal(a.country,a.postalCode);
}
export function initialDelivery(book:Book,country="",postalCode="",city=""):Delivery {
  const matches=book.entries.filter(a=>(!country || country===a.country) && (!city || a.city.toLowerCase()===city.toLowerCase()));
  // A destination selected at checkout takes precedence over a different saved address.
  const postalKey = (value:string) => value.replace(/\s/g,"").toUpperCase();
  const saved = postalCode ? matches.find(a=>postalKey(a.postalCode)===postalKey(postalCode)) : matches[0];
  return saved ??
    {name:book.name,phone:book.phone,country,postalCode,city,line1:"",line2:"",region:""};
}
export function readDelivery(form:FormData) {
  if(form.get("confirmed")!=="yes") return null;
  try {
    const a=JSON.parse(String(form.get("delivery")));
    const fields=["name","phone","line1","line2","city","region","country","postalCode"];
    if(Object.keys(a).length!==fields.length || !fields.every(k=>typeof a[k]==="string" && a[k].length<=120)) return null;
    return complete(a) ? {...a,phone:internationalPhone(a.country,a.phone)} as Delivery : null;
  } catch { return null; }
}
