"use client";

import { useEffect, useId, useRef, useState } from "react";
import { countryName } from "@/app/verification/countries";
import { Flag } from "./country-picker";
import { PORT_KIND_LABEL, RECENT_PORTS_KEY, RECENT_PORTS_MAX, portMatches, resolvePort, type Port } from "@/lib/ports";

type Props = {
  id: string;
  name: string;
  /** Free text the form submits (a port name or any city). */
  defaultValue?: string;
  /** ISO-2 country to pin suggestions to; empty shows every country. */
  country?: string;
  /** Ports the account used before (server side: past RFQ destinations). */
  history?: readonly string[];
  placeholder?: string;
  required?: boolean;
  className?: string;
  /** Fires when a listed port is picked, so the form can fill the country. */
  onPick?: (port: Port) => void;
  onChange?: (value: string) => void;
};

function readRecent(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_PORTS_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((c): c is string => typeof c === "string").slice(0, RECENT_PORTS_MAX) : [];
  } catch {
    return [];
  }
}

export function rememberPort(code: string) {
  try {
    const next = [code, ...readRecent().filter((c) => c !== code)].slice(0, RECENT_PORTS_MAX);
    window.localStorage.setItem(RECENT_PORTS_KEY, JSON.stringify(next));
  } catch {
    /* Private mode or storage full: the field still works without memory. */
  }
}

const kindIcon: Record<Port["kind"], string> = {
  sea: "M3 17c1.5 1.2 3 1.2 4.5 0s3-1.2 4.5 0 3 1.2 4.5 0 3-1.2 4.5 0M5 14l1.5-6h11L19 14M9 8V5h6v3",
  air: "M3 13l8-2 4-7 2 1-2 6 5 2v2l-6-1-2 6-2-1 1-5-6 2z",
  dry: "M3 16h18M5 16V9h8v7M13 12h5l2 3v1M7 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM17 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3z",
};

/**
 * Destination port autocomplete. Suggests seaports, airports and inland
 * terminals from the global directory, remembers the ports this browser and
 * this account used before, and still accepts any city typed by hand.
 */
export function PortField({ id, name, defaultValue = "", country, history = [], placeholder = "e.g. Jebel Ali", required, className = "", onPick, onChange }: Props) {
  const uid = useId();
  const listId = `${uid}-ports`;
  const wrap = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);
  const field = useRef<HTMLInputElement>(null);
  const picked = resolvePort(value);
  const flagCode = picked?.country ?? (country && !value.trim() ? country : "");
  const lastCountry = useRef(country);

  useEffect(() => {
    const fromHistory = history.map((h) => resolvePort(h)?.code).filter((c): c is string => !!c);
    setRecent([...new Set([...readRecent(), ...fromHistory])].slice(0, RECENT_PORTS_MAX));
  }, [history]);

  useEffect(() => {
    const form = wrap.current?.querySelector("input")?.form;
    if (!form) return;
    const reset = () => { setValue(defaultValue); setOpen(false); };
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [defaultValue]);

  // Country first, then port: when the country changes, drop a port from
  // another country and open the list of that country's seaports.
  useEffect(() => {
    if (lastCountry.current === country) return;
    lastCountry.current = country;
    if (!country) return;
    const current = resolvePort(value);
    if (current && current.country !== country) { setValue(""); onChange?.(""); }
    if (!current || current.country !== country) {
      setActive(-1);
      setOpen(true);
      requestAnimationFrame(() => field.current?.focus({ preventScroll: false }));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [country]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const matches = open ? portMatches(value, { country: country || null, recent, limit: value.trim() ? 8 : country ? 14 : 6 }) : [];
  const browsing = open && !value.trim() && matches.length > 0;
  const heading = browsing ? (country ? `Ports in ${countryName(country) || country}` : "Recent ports") : "";

  function choose(p: Port) {
    setValue(p.name);
    setOpen(false);
    setActive(-1);
    rememberPort(p.code);
    setRecent((r) => [p.code, ...r.filter((c) => c !== p.code)].slice(0, RECENT_PORTS_MAX));
    onChange?.(p.name);
    onPick?.(p);
  }

  return (
    <div ref={wrap} className="relative">
      {flagCode && <span className="pointer-events-none absolute left-3 top-1/2 z-[1] -translate-y-1/2"><Flag code={flagCode} /></span>}
      <input
        ref={field}
        id={id}
        name={name}
        value={value}
        required={required}
        autoComplete="off"
        role="combobox"
        aria-expanded={open && matches.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        className={`${className} ${flagCode ? "pl-10" : ""}`}
        placeholder={country && !picked ? `Choose a port in ${countryName(country) || country}` : placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => { setValue(e.target.value); setOpen(true); setActive(-1); onChange?.(e.target.value); }}
        onKeyDown={(e) => {
          if (!open || !matches.length) { if (e.key === "ArrowDown") setOpen(true); return; }
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % matches.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a <= 0 ? matches.length - 1 : a - 1)); }
          else if (e.key === "Enter" && active >= 0) { e.preventDefault(); choose(matches[active]); }
          else if (e.key === "Escape") { setOpen(false); setActive(-1); }
        }}
      />
      {open && matches.length > 0 && (
        <ul id={listId} role="listbox" aria-label="Ports"
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-auto rounded-xl border border-[#becfe3] bg-white py-1 shadow-[0_8px_24px_#142c5520]">
          {browsing && <li aria-hidden className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">{heading}</li>}
          {matches.map((p, i) => (
            <li key={p.code} id={`${listId}-${i}`} role="option" aria-selected={i === active}
              onPointerDown={(e) => { e.preventDefault(); choose(p); }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 text-[13px] ${i === active ? "bg-[#eaf1fc]" : ""}`}>
              <Flag code={p.country} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-heading">{p.name}</span>
                <span className="block truncate text-[11px] text-[#6B7280]">{countryName(p.country) || p.country} · {PORT_KIND_LABEL[p.kind]} · {p.code.replace(/-A$/, "")}</span>
              </span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-[#6B7280]"><path d={kindIcon[p.kind]} /></svg>
            </li>
          ))}
          <li aria-hidden className="px-3 pb-1 pt-1.5 text-[11px] text-[#6B7280]">{country ? "Not listed? Type the port or city — any name is accepted." : "Pick a country first to browse its seaports, or type a port name."}</li>
        </ul>
      )}
    </div>
  );
}
