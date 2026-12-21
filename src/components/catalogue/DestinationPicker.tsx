"use client";

import {PostalPreview} from "@/components/PostalLookup";
import { PostalInput } from "@/components/PostalInput";
import { formatPostal, matchPostal, postalChoice, rememberPostal } from "@/lib/postal-memory";
import {
  COUNTRY_COOKIE,
  DESTINATION_COOKIE_MAX_AGE,
  POSTCODE_COOKIE,
  cleanPostcode,
} from "@/lib/destination-memory";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { CountryPicker } from "@/components/country";
export { Flag } from "@/components/country";

export type DestinationOption = {
  country: string;
  label: string;
  /** The product has a published lane to this market. */
  hasRoutes: boolean;
};

export function setDestinationCookie(name: string, value: string) {
  try {
    const secure = typeof location !== "undefined" && location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${DESTINATION_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
  } catch {
    /* cookies blocked: the page still works, it just will not remember */
  }
}

/**
 * Destination chooser for the dropship catalogue: a searchable country list
 * with flags and a postcode box beside it. Typing a country name, an ISO code
 * or a postcode filters the list; postcodes also lift the countries that use
 * that format to the top. The choice is written to the URL (so the server
 * re-prices) and to a cookie (so the next page opens on the same market).
 */
export function DestinationPicker({
  scope,
  current,
  options,
  postcode: initialPostcode = "",
  showPostcode = true,
  label = "Ship to",
  compact = false,
}: {
  scope: string;
  current: string;
  options: DestinationOption[];
  postcode?: string;
  showPostcode?: boolean;
  label?: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [pending, startTransition] = useTransition();

  const [postcode, setPostcode] = useState(initialPostcode);
  const countries = options
    .map(o => [o.country, o.label] as const);
  const routes = new Set(options.filter(o => o.hasRoutes).map(o => o.country));

  const navigate = (country: string, pc: string) => {
    const params = new URLSearchParams(search?.toString() ?? "");
    params.set("country", country);
    const clean = cleanPostcode(formatPostal(country,pc));
    if (clean) params.set("postcode", clean);
    else params.delete("postcode");
    setDestinationCookie(COUNTRY_COOKIE, country);
    setDestinationCookie(POSTCODE_COOKIE, clean && scope ? [scope,country,clean].join("|") : "");
    if(clean) rememberPostal(scope,country,clean);
    startTransition(() => router.replace(`${pathname}?${params.toString()}`, { scroll: false }));
  };

  function choose(code: string, query: string) {
    const next = code === current && !/\d/.test(query) ? postcode : postalChoice(scope,code,query);
    setPostcode(next);
    if (code !== current || next !== initialPostcode) navigate(code, next);
  }

  const commitPostcode = (value:string) => {
    const clean = cleanPostcode(value);
    if (clean !== postcode) setPostcode(clean);
    if (clean !== cleanPostcode(initialPostcode)) navigate(current, clean);
  };

  const h = compact ? "h-9" : "h-10";
  return (
    <div className="flex w-full min-w-0 flex-wrap items-end gap-2">
      <div className="relative min-w-0 flex-[2_1_220px]">
        <span className="mb-1 block text-[11px] font-semibold text-heading">{label}{pending && " · Loading…"}</span>
        <CountryPicker shipping label={label} value={current} countries={countries} routes={routes} disabled={pending}
          postcodeMatches={q=>matchPostal(scope,q)} onChange={choose}/>
      </div>

      {showPostcode && (current!=="AE"||postcode) && (
        <label className="min-w-0 flex-[1_1_120px]">
          <span className="mb-1 block text-[11px] font-semibold text-heading">Postcode</span>
          <PostalInput country={current} scope={scope}
            autoComplete="postal-code"
            maxLength={20}
            value={postcode}
            disabled={pending}
            change={setPostcode}
            commit={commitPostcode}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
            className={`${h} w-full rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px] uppercase placeholder:normal-case disabled:opacity-60`}
          />
        </label>
      )}
      {showPostcode && postcode && <div className="w-full"><PostalPreview country={current} postal={postcode}/></div>}
    </div>
  );
}
