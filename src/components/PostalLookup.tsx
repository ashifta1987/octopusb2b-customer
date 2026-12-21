"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatPostal } from "@/lib/postal-memory";

type Place = { city: string; state: string };
type Matches = { places: Place[]; area: boolean; source?: string };
type Change = (patch: Partial<Place>) => void;
function ready(country: string, code: string) {
  if (
    !/^[A-Z]{2}$/.test(country) ||
    !/^[A-Z0-9][A-Z0-9 -]{1,15}$/.test(code) ||
    !/[0-9]/.test(code)
  )
    return false;
  const formats: Record<string, RegExp> = {
    CA: /^[A-Z]\d[A-Z](?: \d[A-Z]\d)?$/,
    US: /^\d{5}(?:-\d{4})?$/,
    IN: /^[1-9]\d{5}$/,
    BR: /^\d{5}-\d{3}$/,
    JP: /^\d{3}-\d{4}$/,
    GB: /^[A-Z]{1,2}\d[A-Z0-9]? \d[A-Z]{2}$/,
    NL: /^\d{4}(?: [A-Z]{2})?$/,
    CN: /^\d{6}$/,
    DE: /^\d{5}$/,
    FR: /^\d{5}$/,
    AU: /^\d{4}$/,
    SG: /^\d{6}$/,
  };
  return formats[country]?.test(code) ?? code.length >= 3;
}
export function usePostalLookup(
  country: string,
  postal: string,
  city = "",
  state = "",
  update?: Change,
) {
  const code = formatPostal(country, postal);
  const key = ready(country, code) ? country + ":" + code : "";
  const [result, setResult] = useState<Matches & { key: string }>();
  const latest = useRef({ city, state, update, key });
  const auto = useRef<Partial<Place>>({});
  useLayoutEffect(() => {
    latest.current = { city, state, update, key };
  });
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      let data: Matches = { places: [], area: false };
      try {
        const res = await fetch(
          "/api/postal?" + new URLSearchParams({ country, code }),
          { signal: controller.signal, credentials: "same-origin" },
        );
        if (res.ok) {
          const body = await res.json();
          if (Array.isArray(body.places))
            data = {
              places: body.places.filter(
                (p: Place) =>
                  typeof p?.city === "string" &&
                  p.city &&
                  !(
                    country === "CA" && /^Government of Canada/i.test(p.city)
                  ) &&
                  typeof p.state === "string",
              ),
              area: !!body.area,
              source: body.source,
            };
        }
      } catch {
        /* Address entry remains editable. */
      }
      const now = latest.current;
      if (controller.signal.aborted || now.key !== key) return;
      setResult({ ...data, key });
      if (!now.update || !data.places.length) return;
      const [first] = data.places;
      const patch: Partial<Place> = {};
      const same = (a: string, b: string) =>
        a.trim().toLowerCase() === b.trim().toLowerCase();
      if (
        !now.city &&
        !data.area &&
        data.places.length === 1 &&
        (!now.state || same(now.state, first.state))
      )
        patch.city = first.city;
      if (
        !now.state &&
        first.state &&
        data.places.every((p) => p.state === first.state) &&
        (!now.city || data.places.some((p) => same(now.city, p.city)))
      )
        patch.state = first.state;
      if (patch.city || patch.state) {
        auto.current = patch;
        now.update(patch);
      }
    }, 400);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [country, code, key]);
  function reset(next: string) {
    if (formatPostal(country, next) === code) return {};
    const patch: Partial<Place> = {};
    if (auto.current.city && auto.current.city === city) patch.city = "";
    if (auto.current.state && auto.current.state === state) patch.state = "";
    auto.current = {};
    return patch;
  }
  const found = result?.key === key ? result : undefined;
  const places = found?.places ?? [];
  const label = (p: Place) => [p.city, p.state].filter(Boolean).join(", ");
  const hint = key ? (
    <div
      role="status"
      className="min-w-0 text-xs font-normal leading-5 text-slate-600 sm:col-span-2"
    >
      {!found ? (
        "Looking up location…"
      ) : !places.length ? (
        update ? (
          "No match. Enter the city and region manually."
        ) : (
          ""
        )
      ) : (
        <>
          {update &&
          (places.length > 1 ||
            found.area ||
            city !== places[0].city ||
            !!(places[0].state && state !== places[0].state)) ? (
            <select
              aria-label="Postal code suggestions"
              className="block w-full min-w-0 max-w-full rounded-md border border-slate-300 bg-white p-2 text-sm"
              value=""
              onChange={(e) => {
                const p = places[Number(e.target.value)];
                if (!p || !e.target.value) return;
                auto.current = {
                  city: p.city,
                  ...(p.state ? { state: p.state } : {}),
                };
                update(auto.current);
              }}
            >
              <option value="">
                {found.area
                  ? "Choose a nearby locality"
                  : "Choose a matching locality"}
              </option>
              {places.map((p, i) => (
                <option key={i} value={i}>
                  {label(p)}
                </option>
              ))}
            </select>
          ) : (
            <span>
              {found.area ? "Area · " : ""}
              {label(places[0])}
              {places.length > 1
                ? " and " + (places.length - 1) + " more"
                : ""}{" "}
              ·{" "}
            </span>
          )}
          {found.source === "viacep" ? (
            <a href="https://viacep.com.br/" target="_blank" rel="noreferrer">
              ViaCEP
            </a>
          ) : found.source === "postcodes" ? (
            <a href="https://postcodes.io/" target="_blank" rel="noreferrer">
              Postcodes.io
            </a>
          ) : (
            <>
              <a
                href="https://www.geonames.org/"
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                GeoNames
              </a>{" "}
              ·{" "}
              <a
                href="https://creativecommons.org/licenses/by/4.0/"
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                CC BY 4.0
              </a>
            </>
          )}
        </>
      )}
    </div>
  ) : null;
  return { hint, reset };
}
export function PostalPreview({
  country,
  postal,
}: {
  country: string;
  postal: string;
}) {
  return usePostalLookup(country, postal).hint;
}
