"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { countries, countryCode, countryName } from "@/app/verification/countries";
import { CountryPicker, Flag, countryAlias } from "./country-picker";

export { CountryPicker, Flag, countryMatches } from "./country-picker";

type FieldProps = Omit<ComponentProps<typeof CountryPicker>, "countries"> & {
  codes?: readonly string[];
  preferred?: readonly string[];
};

function resolve(value = "") {
  const code = countryCode(value);
  if (code || !value.trim()) return code;
  return countryAlias(value) ?? "";
}

function options(codes?: readonly string[], preferred: readonly string[] = []) {
  const allowed = codes && new Set(codes);
  const rows = allowed ? countries.filter(([code]) => allowed.has(code)) : countries;
  if (!preferred.length) return rows;
  const recent = new Set(preferred.map(resolve));
  return [...rows].sort(([a], [b]) => Number(recent.has(b)) - Number(recent.has(a)));
}

export function CountryField({ codes, preferred, defaultValue, ...props }: FieldProps) {
  const rows = options(codes, preferred);
  const initial = resolve(defaultValue);
  return (
    <CountryPicker
      countries={rows}
      defaultValue={rows.some(([cc]) => cc === initial) ? initial : ""}
      {...props}
    />
  );
}

export function CountryText({ value }: { value: string }) {
  const code = resolve(value);
  return code ? (
    <span className="inline-flex items-center gap-2 align-middle">
      <Flag code={code} />
      {countryName(code)}
    </span>
  ) : (
    <>{value}</>
  );
}

type MarketProps = {
  codes?: readonly string[];
  value?: string[];
  onChange?: (next: string[]) => void;
  name?: string;
  limit?: number;
  label: string;
};

export function Markets({ codes, value, onChange, name, limit, label }: MarketProps) {
  const [local, setLocal] = useState<string[]>([]);
  const field = useRef<HTMLInputElement>(null);
  const selected = value ?? local;
  const available = options(codes).filter(([code]) => !selected.includes(code));
  function update(next: string[]) {
    setLocal(next);
    onChange?.(next);
  }
  useEffect(() => {
    const form = field.current?.form;
    const reset = () => setLocal([]);
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, []);
  return (
    <div className="grid min-w-0 gap-1 text-[13px] font-semibold text-heading">
      {label}
      {name && <input type="hidden" name={name} ref={field} value={selected.join(",")} />}
      <CountryPicker
        label={label}
        countries={available}
        value=""
        required={!selected.length}
        disabled={!available.length || (!!limit && selected.length >= limit)}
        placeholder={limit && selected.length >= limit ? "Country limit reached" : "Add a country"}
        onChange={(code) => update([...selected, code])}
      />
      <div className="flex flex-wrap gap-2">
        {selected.map((code) => (
          <button
            key={code}
            type="button"
            aria-label={"Remove " + countryName(code)}
            onClick={() => update(selected.filter((c) => c !== code))}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 text-left font-medium"
          >
            <CountryText value={code} /> <span aria-hidden>×</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export { PortField, rememberPort } from "./port-field";
