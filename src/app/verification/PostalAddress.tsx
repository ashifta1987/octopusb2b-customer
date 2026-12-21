"use client";

import { PostalInput } from "@/components/PostalInput";
import {usePostalLookup} from "@/components/PostalLookup";
type Fields = Record<string,string>;
const input = "mt-1 block w-full rounded-md border border-slate-300 bg-white p-2 font-normal";
const states = ["Andaman and Nicobar Islands","Andhra Pradesh","Arunachal Pradesh","Assam","Bihar","Chandigarh","Chhattisgarh","Dadra and Nagar Haveli and Daman and Diu","Delhi","Goa","Gujarat","Haryana","Himachal Pradesh","Jammu and Kashmir","Jharkhand","Karnataka","Kerala","Ladakh","Lakshadweep","Madhya Pradesh","Maharashtra","Manipur","Meghalaya","Mizoram","Nagaland","Odisha","Puducherry","Punjab","Rajasthan","Sikkim","Tamil Nadu","Telangana","Tripura","Uttar Pradesh","Uttarakhand","West Bengal"];
const emirates = ["Abu Dhabi","Ajman","Dubai","Fujairah","Ras Al Khaimah","Sharjah","Umm Al Quwain"];

export function PostalAddress({ scope, fields, update }: { scope:string; fields: Fields; update: (changes: Fields) => void }) {
  const { country, postal = "", city = "", state = "" } = fields;
  const india = country === "IN";
  const us = country === "US";
  const postalRequired = india || us || (fields.account_type === "individual" && "AU AR MY PH GB CA DE FR IT ES BR CN JP PK BD LK NZ ZA SA SG NL BE CH AT PL KR TR MX RU ID TH".split(" ").includes(country));
  const regions = india ? states : country === "AE" ? emirates : [];
  const lookup=usePostalLookup(country,postal,city,state,update);
  return <div className="grid gap-4 sm:grid-cols-2">
    <label className="font-medium">{india ? "PIN code" : us ? "ZIP code" : postalRequired ? "Postal code" : "ZIP / Postal code (if applicable)"}
      <PostalInput className={input} scope={scope} country={country} inputMode={india || us ? "numeric" : "text"}
        required={postalRequired} maxLength={india ? 6 : us ? 5 : 12} {...(india || us ? {pattern:india ? "[1-9][0-9]{5}" : "[0-9]{5}", placeholder:india ? "6-digit PIN code" : "5-digit ZIP code"} : {})}
        value={postal} change={value => update({...lookup.reset(value),postal:value})} />
    </label>
    <label className="font-medium">{country === "AE" ? "Emirate" : india ? "State / Union territory" : "State / Province / Region"}
      {regions.length ? <select className={input} autoComplete="address-level1" required value={state}
        onChange={e => update({state:e.target.value})}>
        <option value="">Select a region</option>
        {state && !regions.includes(state) && <option>{state}</option>}
        {regions.map(s => <option key={s}>{s}</option>)}
      </select> : <input className={input} autoComplete="address-level1" required={us} maxLength={100} value={state}
        onChange={e => update({state:e.target.value})} />}
    </label>
    <label className="font-medium sm:col-span-2">City / Locality
      <input className={input} required pattern=".*\S.*" autoComplete="address-level2" maxLength={fields.account_type === "individual" ? 80 : 150}
       value={city} onChange={e=>update({city:e.target.value})}/>
    </label>
    {lookup.hint}
  </div>;
}
