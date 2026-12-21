"use client";

import {PlaceInput} from "@/components/PlaceInput";
import { PostalInput } from "@/components/PostalInput";
import {usePostalLookup} from "@/components/PostalLookup";
type Fields = Record<string,string>;
const input = "mt-1 block w-full rounded-md border border-slate-300 bg-white p-2 font-normal";
const states = ["Andaman and Nicobar Islands","Andhra Pradesh","Arunachal Pradesh","Assam","Bihar","Chandigarh","Chhattisgarh","Dadra and Nagar Haveli and Daman and Diu","Delhi","Goa","Gujarat","Haryana","Himachal Pradesh","Jammu and Kashmir","Jharkhand","Karnataka","Kerala","Ladakh","Lakshadweep","Madhya Pradesh","Maharashtra","Manipur","Meghalaya","Mizoram","Nagaland","Odisha","Puducherry","Punjab","Rajasthan","Sikkim","Tamil Nadu","Telangana","Tripura","Uttar Pradesh","Uttarakhand","West Bengal"];
export function PostalAddress({ scope, fields, update }: { scope:string; fields: Fields; update: (changes: Fields) => void }) {
  const { country, postal = "", city = "", state = "" } = fields;
  const india = country === "IN";
  const us = country === "US";
  const regions = india ? states : [];
  const location={country,city,region:state,className:input,change:(city:string,state:string)=>update({city,state})};
  const lookup=usePostalLookup(country,postal,city,state,update);
  return <div className="grid gap-4 sm:grid-cols-2">
    {(country!=="AE"||postal)&&<label className="font-medium">{india ? "PIN code" : us ? "ZIP code" : "ZIP / Postal code (if applicable)"}
      <PostalInput className={input} scope={scope} country={country} inputMode={india || us ? "numeric" : "text"}
        required={india || us} maxLength={india ? 6 : us ? 5 : 12} {...(india || us ? {pattern:india ? "[1-9][0-9]{5}" : "[0-9]{5}", placeholder:india ? "6-digit PIN code" : "5-digit ZIP code"} : {})}
        value={postal} change={value => update({...lookup.reset(value),postal:value})} />
    </label>}
    <label className="font-medium">{country === "AE" ? "Emirate" : india ? "State / Union territory" : "State / Province / Region"}
      {regions.length ? <select className={input} autoComplete="address-level1" required value={state}
        onChange={e => update({state:e.target.value})}>
        <option value="">Select a region</option>
        {state && !regions.includes(state) && <option>{state}</option>}
        {regions.map(s => <option key={s}>{s}</option>)}
      </select> : <PlaceInput {...location} kind="region" required={us||country==="AE"} maxLength={100}/>}
    </label>
    <label className="font-medium sm:col-span-2">City / Locality
      <PlaceInput {...location} kind="city" required pattern=".*\S.*" maxLength={150}/>
    </label>
    {lookup.hint}
  </div>;
}
