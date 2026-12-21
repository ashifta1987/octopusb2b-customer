"use client";
import { useState } from "react";
import { CountryField } from "@/components/country";
import { PostalInput } from "@/components/PostalInput";
import { usePostalLookup } from "@/components/PostalLookup";
export function BrandDestination({ field }: { field: string }) {
  const blank = { country: "", city: "", state: "", postcode: "" };
  const [v, set] = useState(blank);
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
      <label>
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
      </label>
      <label>
        City
        <input
          required
          autoComplete="shipping address-level2"
          name="city"
          className={field}
          maxLength={200}
          value={v.city}
          onChange={(e) => set({ ...v, city: e.target.value })}
        />
      </label>
      <label>
        State or region (optional)
        <input
          autoComplete="shipping address-level1"
          name="region"
          className={field}
          maxLength={200}
          value={v.state}
          onChange={(e) => set({ ...v, state: e.target.value })}
        />
      </label>
      {lookup.hint}
    </>
  );
}
