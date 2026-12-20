export type StockChoice = {id:string; sku:string; name:string; available:number};
export type ShippingMode = "air" | "sea" | "review";
export type RequestItem = {qty:number; id:string} | {qty:number; name:string};

// No address, phone or recipient in a URL. An air estimate is advisory and only
// follows the initial destination. The warehouse validates the final price.
export function shipmentHref(country:string, estimate="") {
  const params=new URLSearchParams({mode:estimate?"air":"review"});
  if (/^[A-Z]{2}$/.test(country)) params.set("country",country);
  if (estimate) params.set("estimate",estimate.slice(0,200));
  return "/warehouse/shipment?"+params;
}

export function parseShipment(form:FormData, countries:readonly string[], needsPostcode:(code:string)=>boolean) {
  const text=(key:string)=>String(form.get(key)??"").trim();
  const source=text("source"), mode=text("mode"), country=text("country");
  const recipient=text("recipient"), phone=text("phone"), street=text("street"), city=text("city");
  const region=text("region"), postcode=text("postcode"), notes=text("notes");
  const estimate=mode==="air" && country===text("estimateCountry") ? text("estimate") : "";
  if(!["stock","planned"].includes(source) || !["air","sea","review"].includes(mode))
    return {error:"Choose the goods and the shipping method."};
  const ids=form.getAll("sku").map(String), quantities=form.getAll("qty").map(String);
  if(!quantities.length || quantities.length>12 || quantities.some(q=>!/^([1-9]\d{0,6})$/.test(q)))
    return {error:"Enter a whole quantity between 1 and 9,999,999 for each item."};
  let items:RequestItem[];
  if(source==="stock"){
    if(ids.length!==quantities.length || new Set(ids).size!==ids.length || ids.some(id=>!/^[0-9a-f-]{36}$/i.test(id)))
      return {error:"Select each warehouse product once."};
    items=ids.map((id,index)=>({id,qty:Number(quantities[index])}));
  }else{
    const name=text("product");
    if(name.length<2 || name.length>160 || quantities.length!==1 || /[\r\n]/.test(name)) return {error:"Describe the goods to ship."};
    items=[{name,qty:Number(quantities[0])}];
  }
  if(!countries.includes(country) || !recipient || !street || !city || (needsPostcode(country)&&!postcode))
    return {error:"Complete the recipient and delivery address, including any required postcode."};
  if(!/^[+0-9 ().-]+$/.test(phone) || !/^\d{6,15}$/.test(phone.replace(/\D/g,"")))
    return {error:"Enter a phone number with the country code."};
  if([recipient,phone,street,city,region,postcode,estimate].some(v=>v.length>200||/[\r\n]/.test(v)) || notes.length>600 || postcode.length>20)
    return {error:"Check the delivery fields and shorten any long notes."};
  return {details:{source,items,mode,country,recipient,phone,street,city,region,postcode,notes,estimate}};
}
