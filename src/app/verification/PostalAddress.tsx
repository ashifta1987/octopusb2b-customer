"use client";

import { PostalInput } from "@/components/PostalInput";
import { formatPostal } from "@/lib/postal-memory";
import { useEffect, useState } from "react";

type Place = { city: string; state: string };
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
  const code = formatPostal(country,postal);
  const ready = !!country && (country==="CA" ? /^[A-Z]\d[A-Z](?: \d[A-Z]\d)?$/.test(code) : india ? /^[1-9]\d{5}$/.test(code) : us ? /^\d{5}$/.test(code) : /^[A-Z0-9][A-Z0-9 -]{1,11}$/.test(code));
  const key = country + ":" + code;
  const [manual,setManual] = useState(false);
  const [result,setResult] = useState<{ key: string; places: Place[] }>();
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      let places: Place[] = [];
      try {
        const query = new URLSearchParams({ country, code });
        const response = await fetch("/api/postal?" + query, { signal: controller.signal });
        if (response.ok) places = (await response.json()).places ?? [];
      } catch { /* Manual entry remains available. */ }
      if (!controller.signal.aborted) setResult({key,places});
    }, 450);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, ready, country, code]);
  const places = ready && result?.key === key ? result.places : [];
  const selected = places.findIndex(p => p.city === city && (!p.state || state === p.state));
  const list = places.length > 0 && !manual && (!city || selected >= 0);
  return <div className="grid gap-4 sm:grid-cols-2">
    <label className="font-medium">{country === "AE" ? "Emirate" : india ? "State / Union territory" : "State / Province / Region"}
      {regions.length ? <select className={input} autoComplete="address-level1" required value={state}
        onChange={e => update({state:e.target.value,city:""})}>
        <option value="">Select a region</option>
        {state && !regions.includes(state) && <option>{state}</option>}
        {regions.map(s => <option key={s}>{s}</option>)}
      </select> : <input className={input} autoComplete="address-level1" required={us} maxLength={100} value={state}
        onChange={e => update({state:e.target.value})} />}
    </label>
    <label className="font-medium">{india ? "PIN code" : us ? "ZIP code" : postalRequired ? "Postal code" : "ZIP / Postal code (if applicable)"}
      <PostalInput className={input} scope={scope} country={country} inputMode={india || us ? "numeric" : "text"}
        required={postalRequired} maxLength={india ? 6 : us ? 5 : 12} {...(india || us ? {pattern:india ? "[1-9][0-9]{5}" : "[0-9]{5}", placeholder:india ? "6-digit PIN code" : "5-digit ZIP code"} : {})}
        value={postal} change={value => { if(formatPostal(country,value)===code){update({postal:value});return} setManual(false); update({postal:value,city:""}); }} />
    </label>
    <div className="sm:col-span-2">
      <label className="block font-medium">City / Locality
        {list ? <select className={input} required value={selected < 0 ? "" : String(selected)}
          onChange={e => {
            if (!e.target.value) { update({city:""}); return; }
            const p = places[Number(e.target.value)];
            update({city:p.city, state:p.state || state});
          }}>
          <option value="">Select your city or locality</option>
          {places.map((p,i) => <option key={i} value={i}>{p.city}{p.state ? " — " + p.state : ""}</option>)}
        </select> : <input className={input} required pattern=".*\S.*" autoComplete="address-level2" maxLength={fields.account_type === "individual" ? 80 : 150}
          value={city} onChange={e => { setManual(true); update({city:e.target.value}); }} />}
      </label>
      <p role="status" className="mt-1 text-xs text-slate-600">{!ready ? "Enter your postal code for city suggestions, or type your city." :
        result?.key !== key ? "Looking up cities…" : !places.length ? "No suggestions available. Enter the city manually." :
        list ? "Selecting a city also fills in the state when available." : "You can enter your city manually."}</p>
      {places.length > 0 && <button className="mt-2 text-sm font-medium text-blue-700" type="button"
        onClick={() => { setManual(list); if (!list) update({city:""}); }}>
        {list ? "Enter city manually" : "Choose from suggestions"}
      </button>}
    </div>
  </div>;
}
