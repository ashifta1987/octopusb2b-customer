"use client";

import {regionLabel} from "@/lib/address-policy";
import {PlaceInput} from "@/components/PlaceInput";
import {usePostalLookup} from "@/components/PostalLookup";
import { PostalInput } from "@/components/PostalInput";
import { useState } from "react";
import Link from "next/link";
import { CountryField, CountryText } from "@/components/country";
import { ActionForm, Field, area, field, type FormState } from "@/components/forms";
import { Card, TwoCol } from "@/components/detail";
import { destinations, needsPostcode } from "@/lib/shipping-parcel";
import type { Delivery } from "@/lib/delivery";
import {seaNotes, type FreightContext, type FreightStage} from "@/lib/sea-freight";
import type { StockChoice, ShippingMode } from "@/lib/shipment-request";

const modes = [
  ["review","Recommend a route","Compare options"],
  ["air","Air","Dropshipping and samples"],
  ["sea","Sea","Manual freight quote"],
] as const;

type Props = {
  scope:string;
  context:FreightContext|null;
  address?:Delivery;
  action:(prev:FormState,form:FormData)=>Promise<FormState>;
  stock:StockChoice[];
  initialSku?:string;
  initialCountry:string;
  initialMode:ShippingMode;
  estimate:string;
};

export function ShipmentForm({scope,context,address,action,stock,initialSku,initialCountry,initialMode,estimate}:Props) {
  const [source,setSource]=useState(stock.length?"stock":"planned");
  const [mode,setMode]=useState(initialMode);
  const [stage,setStage]=useState<FreightStage>(context?.stage??"estimate");
  const sea=mode==="sea";
  const final=stage==="dispatch";
  const notesLimit=sea ? 600-seaNotes(stage,"x",context??undefined).length+1 : 600;
  const [country,setCountry]=useState(initialCountry);
  const [lines,setLines]=useState([{id:initialSku??"",qty:"1"}]);
  const [values,setValues]=useState<Record<string,string>>(address ? {
    recipient:address.name,phone:address.phone,city:address.city,region:address.region,
    street:[address.line1,address.line2].filter(Boolean).join(", "),postcode:address.postalCode,
  } : {});
  const location={country,city:values.city??"",region:values.region??"",className:field,change:(city:string,region:string)=>setValues(v=>({...v,city,region}))};
  const lookup=usePostalLookup(country,values.postcode??"",values.city??"",values.region??"",patch=>
    setValues(v=>({...v,city:patch.city??v.city??"",region:patch.state??v.region??""})));
  const bind=(name:string)=>({name,value:values[name]??"",onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>
    setValues(v=>({...v,[name]:e.target.value}))});
  const update=(i:number,change:Partial<typeof lines[number]>)=>
    setLines(prev=>prev.map((line,n)=>n===i?{...line,...change}:line));
  const airEstimate=mode==="air" && country===initialCountry ? estimate : "";
  const fromStock=source==="stock";
  return <TwoCol aside={<>
    <div className="rounded-xl bg-[#0a1039] p-5 text-white">
      <h2 className="text-lg font-bold">Shipment overview</h2>
      <dl className="mt-4 space-y-3 text-sm">
        <div><dt className="text-blue-200">Goods</dt><dd>{context?.reference??(fromStock?"Warehouse stock":"Planned shipment")}</dd></div>
        <div><dt className="text-blue-200">Method</dt><dd>{modes.find(m=>m[0]===mode)?.[1]}</dd></div>
        <div><dt className="text-blue-200">Destination</dt><dd>{country?<CountryText value={country}/>:"Choose a country"}</dd></div>
      </dl>
    </div>
    <Card title="What happens next">
      <ol className="list-decimal space-y-2 pl-4 text-sm">
        <li>{sea ? (final ? "Our team checks the final packing list, route and any freight already included." : "Our team estimates sea freight and delivery time. Ask for a final quote when the goods are packed.") : "Our team reviews the goods, route and delivery address."}</li>
        <li>Check the quote and delivery time in Shipment requests.</li>
        <li>{sea ? (final
          ? "Review the price, delivery time and terms. Tick the confirmation box and select “Approve sea freight quote”. Our team will arrange booking manually."
          : "An early estimate is for planning only. You can approve the final quote when the goods are ready.")
          : "Reply to approve the final quote before we book. Tracking follows carrier handoff."}</li>
      </ol>
      <Link className="mt-4 block text-sm font-semibold text-primary" href="/requests?path=shipment">View shipment requests →</Link>
    </Card>
    <Card title="Sending goods to us?">
      <p className="text-sm">Use an inbound booking for goods arriving at the warehouse.</p>
      <Link className="mt-3 block text-sm font-semibold text-primary" href="/warehouse/inbound">Send stock to warehouse →</Link>
    </Card>
  </>}>
    <ActionForm action={action} requireVerification submit={sea ? (final ? "Request final sea freight quote" : "Request sea freight estimate") : "Send shipment request"} className="grid min-w-0 gap-4">
      <Card title="1. Goods to ship">
        {context ? <div className="space-y-1 text-sm">
          <strong>{context.reference}</strong>
          <p>{context.quantity.toLocaleString()} × {context.product}</p>
          {context.terms && <p>{context.terms}</p>}
        </div> : <>
        {stock.length>0 ? <Field label="Stock source">
          <select name="source" className={field} value={source} onChange={e=>setSource(e.target.value)}>
            <option value="stock">Available warehouse stock</option>
            <option value="planned">Planned goods · quote only</option>
          </select>
        </Field> : <><input type="hidden" name="source" value="planned"/>
          <p className="text-sm text-slate-600">No stock is available to release. You can still request a quote for planned goods.</p></>}
        {fromStock ? <>
          {lines.map((line,i)=>{
            const choice=stock.find(row=>row.id===line.id);
            return <div key={i} className="mt-3 grid min-w-0 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_120px_auto]">
              <Field label={"Product "+(i+1)}>
                <select className={field} required name="sku" value={line.id} onChange={e=>update(i,{id:e.target.value,qty:"1"})}>
                  <option value="">Choose a product</option>
                  {stock.map(r=><option key={r.id} disabled={lines.some((l,n)=>n!==i&&l.id===r.id)} value={r.id}>{r.sku} · {r.name} · {r.available} available</option>)}
                </select>
              </Field>
              <Field label="Quantity"><input className={field} type="number" name="qty" required min={1} max={Math.min(choice?.available??9999999,9999999)} value={line.qty} onChange={e=>update(i,{qty:e.target.value})}/></Field>
              {lines.length>1 && <button type="button" className="min-h-10 text-sm text-primary" onClick={()=>setLines(ls=>ls.filter((_,n)=>n!==i))}>Remove</button>}
            </div>;
          })}
          {lines.length<Math.min(12,stock.length) && <button type="button" className="mt-3 min-h-10 text-sm font-semibold text-primary" onClick={()=>setLines(ls=>[...ls,{id:"",qty:"1"}])}>+ Add another product</button>}
        </> : <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px]">
          <Field label="Product or SKU"><input {...bind("product")} required minLength={2} maxLength={160} className={field} placeholder="e.g. Navy travel kits"/></Field>
          <Field label="Quantity"><input {...bind("qty")} required type="number" min={1} max={9999999} className={field}/></Field>
        </div>}
        </>}
      </Card>
      <Card title="2. Shipping method">
        {initialMode==="sea" ? <><input name="mode" type="hidden" value="sea"/><strong>Sea freight · {final ? "Dispatch review" : "Early estimate"}</strong></> : (
        <fieldset className="grid gap-2 sm:grid-cols-3">
          <legend className="sr-only">Preferred transport</legend>
          {modes.map(([id,title,copy])=><label key={id} className={"cursor-pointer rounded-xl border p-3 text-sm "+(mode===id?"border-blue-700 bg-blue-50":"border-slate-300")}>
            <input type="radio" name="mode" className="mr-1.5" checked={mode===id} value={id} onChange={()=>setMode(id)}/>
            <strong>{title}</strong><span className="mt-1 block text-xs text-slate-600">{copy}</span>
          </label>)}
        </fieldset>)}
        {!context && sea && <div className="mt-3"><Field label="Quote needed">
          <select className={field} name="stage" value={stage} onChange={e=>setStage(e.target.value==="dispatch"?"dispatch":"estimate")}>
            <option value="estimate">Early estimate for planning</option>
            <option value="dispatch">Final quote for goods ready to ship</option>
          </select>
        </Field></div>}
        <p className="mt-3 text-sm" role="status">{sea ? (final ? "We’ll confirm freight and estimated delivery time before dispatch. Open Shipment requests to review and approve the final quote." : "Our team will estimate freight and delivery time now and reconfirm both before dispatch.") : airEstimate ? <>Air parcel estimate for review · {airEstimate}</> :
          mode==="air"?"We’ll check air service availability and packed weight.":"Our team will quote this shipment separately. Air parcel rates do not apply."}</p>
        {airEstimate && <><input type="hidden" name="estimate" value={airEstimate}/><input type="hidden" name="estimateCountry" value={initialCountry}/></>}
      </Card>
      <Card title="3. Delivery address">
        {sea && <p className="mb-3 text-sm">Check the destination for this quote. Editing it here leaves your order and saved addresses unchanged.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Recipient"><input {...bind("recipient")} required autoComplete="shipping name" maxLength={120} className={field}/></Field>
          <Field label="Phone with country code"><input {...bind("phone")} type="tel" required autoComplete="shipping tel" maxLength={32} className={field}/></Field>
          <div className="grid min-w-0 gap-1 text-[13px] font-semibold">Country
            <CountryField shipping label="Country" codes={destinations} name="country" value={country} required onChange={code=>{setCountry(code);setValues(v=>({...v,postcode:"",region:"",city:""}));}}/>
          </div>
          {country!=="AE"&&<Field label={needsPostcode(country)?"Postcode":"Postcode (if applicable)"}><PostalInput scope={scope} country={country} name="postcode" value={values.postcode??""} change={postcode=>{const patch=lookup.reset(postcode);setValues(v=>({...v,postcode,city:patch.city??v.city??"",region:patch.state??v.region??""}))}} required={needsPostcode(country)} autoComplete="shipping postal-code" maxLength={20} className={field}/></Field>}
          <Field label="City"><PlaceInput {...location} kind="city" required name="city" autoComplete="shipping address-level2" maxLength={100}/></Field>
          <div className="sm:col-span-2"><Field label="Street, unit and building"><input {...bind("street")} required autoComplete="shipping address-line1" maxLength={200} className={field}/></Field></div>
          <Field label={regionLabel(country)}><PlaceInput {...location} kind="region" name="region" autoComplete="shipping address-level1" maxLength={100}/></Field>
          {lookup.hint}
          <div className="sm:col-span-2"><Field label="Shipment notes (optional)" help="Include any pickup details, carton sizes, weight, special handling or deadlines.">
            <textarea {...bind("notes")} rows={3} maxLength={notesLimit} className={area}/>
          </Field></div>
        </div>
      </Card>
      <p className="text-sm text-slate-600">This submits a request for review. No stock is reserved, payment taken or carrier booked.</p>
    </ActionForm>
  </TwoCol>;
}
