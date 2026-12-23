"use client";
import {regionLabel} from "@/lib/address-policy";
import {PlaceInput} from "@/components/PlaceInput";
import {usePostalLookup} from "@/components/PostalLookup";
import {PostalInput} from "@/components/PostalInput";
import {recentPostal} from "@/lib/postal-memory";
import {DeliveryGate} from "@/components/forms";
import {useContext,useState,useRef} from "react";
import {CountryField} from "@/components/country";
import {countryName} from "@/app/verification/countries";
import {internationalPhone} from "@/app/verification/phone";
import {destinations} from "@/lib/shipping-parcel";
import {complete,deliveryPostal,requiresPostal,initialDelivery,type Book,type Delivery} from "@/lib/delivery";

export function DeliverySummary({a}:{a:Delivery}) {
  return <address className="text-sm not-italic leading-6 [overflow-wrap:anywhere]">
    <strong>{a.name}</strong> · {a.phone}<br/>{[a.line1,a.line2].filter(Boolean).join(", ")}<br/>
    {[a.city,a.region,a.postalCode,countryName(a.country)].filter(Boolean).join(", ")}
  </address>;
}
export function DeliveryCard({scope,book,a,change,confirmed,confirm,restriction}:{scope?:string;book:Book;a:Delivery;change:(next:Delivery)=>void;confirmed:boolean;confirm:(v:boolean)=>void;restriction?:string}) {
  const panel=useRef<HTMLElement>(null);
  const [editing,edit]=useState(!complete(a));
  const [attempt,tried]=useState(false);
  const lookup=usePostalLookup(a.country,editing?a.postalCode:"",a.city,a.region,({city=a.city,state=a.region})=>change({...a,city,region:state}));
  const style="mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base font-normal focus:ring-2 focus:ring-blue-300";
  const fields=[
    ["name","Recipient name","name",80,true],["phone","Phone","tel",32,true],
    ["line1","Street address","address-line1",120,true],["line2","Apartment, floor or unit","address-line2",120,false],
    ["postalCode","Postcode","postal-code",20,requiresPostal(a.country)],
    ["region",regionLabel(a.country),"address-level1",80,false],["city","City","address-level2",80,true]
  ] as const;
  return <section ref={panel} className="delivery-card min-w-0 rounded-xl border border-line bg-white p-4 text-sm text-heading">
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-bold">Delivery address</h2>
      {!editing && <button type="button" className="min-h-10 font-semibold text-primary underline" onClick={()=>{confirm(false);edit(true)}}>Edit address</button>}
    </div>
    {editing ? <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
      {!!book.entries.length && <label className="min-w-0 font-semibold sm:col-span-2">Saved addresses
        <select className={style} value="" onChange={e=>{if(e.target.value!=="")change(book.entries[Number(e.target.value)])}}>
          <option value="">Choose a saved address</option>
          {book.entries.map((v,i)=><option key={i} value={i}>{[v.line1,v.city,v.postalCode,v.country].filter(Boolean).join(", ")}</option>)}
        </select></label>}
      <div className="min-w-0 font-semibold sm:col-span-2">Country
        <CountryField shipping required label="Country" codes={destinations} value={a.country} onChange={country=>{if(country!==a.country)change({...a,country,postalCode:scope && country!=="AE" ? recentPostal(scope,country)[0]??"" : "",region:"",city:"",line1:"",line2:"",phone:""})}}/>
      </div>
      {fields.filter(([k])=>k!=="postalCode"||a.country!=="AE"||!!a.postalCode).map(([k,label,auto,max,required])=>{
        const error=k==="phone" && a.phone && !internationalPhone(a.country,a.phone) ? "Check the phone number for this country." :
          k==="postalCode" && a.postalCode && !deliveryPostal(a.country,a.postalCode) ? "Check the postcode format." :
          attempt && required && !a[k].trim() ? "Required" : "";
        return <label key={k} className={`min-w-0 font-semibold ${k==="line1"||k==="line2"?"sm:col-span-2":""}`}>{label}{!required && <span className="font-normal"> (optional)</span>}
          {k==="region"||k==="city" ? <PlaceInput country={a.country} kind={k} region={a.region} city={a.city}
            change={(city,region)=>change({...a,city,region})} maxLength={max} className={style} required={required} aria-invalid={!!error} autoComplete={"shipping "+auto}/> :
           k==="postalCode" ? <PostalInput country={a.country} scope={scope??""} value={a.postalCode} className={style} required={required} aria-invalid={!!error} change={postalCode=>{const patch=lookup.reset(postalCode);change({...a,postalCode,city:patch.city??a.city,region:patch.state??a.region})}}/> :
          <input type={k==="phone"?"tel":"text"} className={style} autoComplete={"shipping "+auto} maxLength={max} required={required} aria-invalid={!!error} value={a[k]} onChange={e=>change({...a,[k]:e.target.value})}/>}
          {error && <span className="text-xs text-red-700">{error}</span>}
        </label>
      })}
      {lookup.hint}
    </div> : <DeliverySummary a={a}/>}
    {restriction ? <p role="alert" className="mt-3 text-amber-800">{restriction}</p> :
    confirmed ? <p role="status" className="mt-3 font-semibold text-green-800">✓ Delivery address confirmed</p> :
    <button type="button" className="mt-3 min-h-11 w-full rounded-lg bg-primary px-3 font-semibold text-white"
      onClick={()=>{
        tried(true);
        if(complete(a)){edit(false);confirm(true);return}
        requestAnimationFrame(()=>{
          const target=panel.current?.querySelector<HTMLElement>('input[aria-invalid="true"],select[aria-invalid="true"],input:invalid,select:invalid');
          target?.focus();
        });
      }}>Confirm delivery address</button>}
    {attempt && !complete(a) && <p role="alert" className="mt-2 text-red-700">Choose a country and check the required fields.</p>}
  </section>;
}

export function OrderDelivery({book,country="",city="",children}:{book:Book;country?:string;city?:string;children:React.ReactNode}){
  const [a,set]=useState(initialDelivery(book,country,"",city));
  const [confirmed,setConfirmed]=useState(false);
  const gate=useContext(DeliveryGate);
  function confirm(v:boolean){setConfirmed(v);gate?.(v)}
  const mismatch=(country && country!==a.country) || (city && city.toLowerCase()!==a.city.trim().toLowerCase());
  return <>
    <DeliveryCard key={country+city} book={book} a={a} change={v=>{set(v);confirm(false)}} confirmed={confirmed} confirm={confirm}
      restriction={mismatch ? "This freight quote covers "+[city,countryName(country)].filter(Boolean).join(", ")+". Request updated freight for another destination." : undefined}/>
    <input type="hidden" name="delivery" value={JSON.stringify(a)}/>
    <input type="hidden" name="confirmed" value={confirmed?"yes":"no"}/>
    <fieldset className="min-w-0 space-y-3 disabled:opacity-50" disabled={!confirmed || !!mismatch}>{children}</fieldset>
  </>;
}
