"use client";
import {regionLabel} from "@/lib/address-policy";
import {PlaceInput} from "@/components/PlaceInput";
import { useState } from "react";
import { CountryField } from "@/components/country";
import { PostalInput } from "@/components/PostalInput";
import { usePostalLookup } from "@/components/PostalLookup";
export function BrandDestination({ field }: { field: string }) {
  const blank = { country: "", city: "", state: "", postcode: "" };
  const [v, set] = useState(blank);
  const location={country:v.country,city:v.city,region:v.state,className:field,change:(city:string,state:string)=>set({...v,city,state})};
  const lookup = usePostalLookup(
    v.country,
    v.postcode,
    v.city,
    v.state,
    (patch) => set((prev) => ({ ...prev, ...patch })),
  );
  return (
    <>
      <label>
        Country
        <CountryField
          name="country"
          label="Country"
          required
          value={v.country}
          onChange={(country) => set({ ...blank, country })}
        />
      </label>
      {v.country!=="AE"&&<label>
        Postal code (if applicable)
        <PostalInput
          scope=""
          country={v.country}
          name="postcode"
          className={field}
          value={v.postcode}
          change={(postcode) =>
            set({ ...v, ...lookup.reset(postcode), postcode })
          }
        />
      </label>}
      <label>{regionLabel(v.country)} (optional)
        <PlaceInput {...location} kind="region" name="region" autoComplete="shipping address-level1" maxLength={200}/>
      </label>
      <label>City
        <PlaceInput {...location} kind="city" required name="city" autoComplete="shipping address-level2" maxLength={200}/>
      </label>
      {lookup.hint}
    </>
  );
}
