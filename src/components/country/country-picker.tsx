"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./country-picker.css";
import { shippingMarkets } from "@/lib/shipping-markets";

export type Countries = readonly (readonly [code: string, name: string])[];
type Props = {
  countries: Countries;
  label: string;
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  clearable?: boolean;
  onChange?: (code: string, search: string) => void;
  postcodeMatches?: (search: string) => string[];
  shipping?: boolean;
  routes?: ReadonlySet<string>;
};

const aliases = new Map([
  ["usa", "US"],
  ["uk", "GB"],
  ["uae", "AE"],
  ["turkey", "TR"],
  ["ksa", "SA"],
]);
const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}|[.’']/gu, "")
    .trim();

export const countryAlias = (value: string) => aliases.get(normalize(value));

export function countryMatches(countries: Countries, query: string, preferred: readonly string[] = []) {
  const term = normalize(query);
  const exact = aliases.get(term) ?? term.toUpperCase();
  const first = new Set([exact, ...preferred]);
  const byCode = new Map(countries);
  const top = [...first].flatMap((code) => (byCode.has(code) ? [[code, byCode.get(code)!] as const] : []));
  return [
    ...top,
    ...countries.filter(
      ([code, name]) =>
        !first.has(code) && (!term || normalize(name).includes(term) || code.startsWith(term.toUpperCase())),
    ),
  ];
}

// The local 2x sprite is indexed by the first and second letters of the ISO code.
export function Flag({ code, className = "" }: { code: string; className?: string }) {
  const cc = code.toUpperCase();
  if (cc === "ZZ" || !/^[A-Z]{2}$/.test(cc)) return null;
  const x = (cc.charCodeAt(1) - 65) * 4;
  const y = (cc.charCodeAt(0) - 65) * 4;
  return (
    <span
      aria-hidden
      className={"ob-country-flag " + className}
      style={{ backgroundPosition: x + "% " + y + "%" }}
    />
  );
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export function SellingCountry({ codes, ...props }: Pick<Props, "id" | "value" | "name" | "onChange" | "disabled"> & { codes: readonly string[] }) {
  const countries = codes.map(code => [code, regionNames.of(code) || code] as const);
  return <CountryPicker {...props} countries={countries} required shipping label="Selling country" />;
}

export function CountryPicker({
  countries,
  label,
  name,
  id,
  value,
  defaultValue = "",
  placeholder = "Select country",
  disabled,
  required,
  clearable,
  onChange,
  shipping,
  postcodeMatches,
  routes,
}: Props) {
  const uid = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [local, setLocal] = useState(defaultValue);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [invalid, setInvalid] = useState(false);
  const code = value ?? local;
  const selected = countries.find((c) => c[0] === code);
  const open = !!host && !disabled;
  const listId = uid + "-list";
  const destinations = open && !query.trim() ? shippingMarkets(countries) : null;
  const matches = destinations?.rows ?? (open
    ? countryMatches(countries, query, postcodeMatches?.(query.trim()))
    : []);
  const rows =
    clearable && code && !query && !required
      ? [...matches.slice(0, 1), ["", placeholder] as const, ...matches.slice(1)]
      : matches;
  const optionId = (i: number) => uid + "-country-" + i;

  function show() {
    setQuery("");
    setActive(0);
    setHost(trigger.current?.closest("dialog") ?? document.body);
  }
  function close(next?: string) {
    setHost(null);
    trigger.current?.focus({ preventScroll: true });
    if (next === undefined) return;
    setInvalid(false);
    setLocal(next);
    if (next !== code || postcodeMatches) onChange?.(next, query.trim());
  }
  useLayoutEffect(() => {
    const form = trigger.current?.form;
    if (!form) return;
    const reset = () => {
      setLocal(defaultValue);
      setInvalid(false);
      setHost(null);
    };
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [defaultValue]);

  // Portal out of scroll containers, but stay inside modal dialogs so search remains focusable.
  useLayoutEffect(() => {
    if (!open) return;
    const anchor = trigger.current!;
    const panel = menu.current!;
    const viewport = window.visualViewport;
    function place() {
      const rect = anchor.getBoundingClientRect();
      const top = viewport?.offsetTop ?? 0;
      const left = viewport?.offsetLeft ?? 0;
      const width = viewport?.width ?? document.documentElement.clientWidth;
      const bottom = top + (viewport?.height ?? window.innerHeight);
      const available = Math.min(width - 16, Math.max(rect.width, 312));
      const above = rect.top - top,
        below = bottom - rect.bottom;
      // Avoid leaving a floating menu behind when the form is scrolled away.
      if (rect.bottom < top || rect.top > window.innerHeight) {
        setHost(null);
        return;
      }
      const flip = below < 300 && above > below;
      const height = Math.min(280, bottom - top - 16, Math.max(156, (flip ? above : below) - 15));
      const x = Math.min(Math.max(left + 8, rect.left), left + width - available - 8);
      const y = Math.max(
        top + 8,
        Math.min(bottom - height - 8, flip ? rect.top - height - 7 : rect.bottom + 7),
      );
      Object.assign(panel.style, {
        left: x + "px",
        top: flip ? "auto" : y + "px",
        bottom: flip ? window.innerHeight - y - height + "px" : "auto",
        width: available + "px",
        maxHeight: height + "px",
      });
    }
    const outside = (event: Event) => {
      if (!anchor.contains(event.target as Node) && !panel.contains(event.target as Node)) setHost(null);
    };
    place();
    search.current?.focus({ preventScroll: true });
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
    };
  }, [open]);

  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    const row = box.children[active] as HTMLElement | undefined;
    if (!row || active === 0) box.scrollTop = 0;
    else if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
  }, [active, query, open]);

  return (
    <span className="ob-country-anchor">
      {name && <input type="hidden" name={name} value={code} disabled={disabled} />}
      <button
        type="button"
        id={id ?? uid}
        ref={trigger}
        className="ob-country-trigger"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-invalid={(invalid && !code) || undefined}
        aria-label={label + ", " + (selected?.[1] ?? placeholder)}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            show();
          }
        }}
      >
        {selected ? (
          <Flag code={code} />
        ) : (
          <svg
            aria-hidden
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          >
            <circle cx="12" cy="12" r="9.5" />
            <ellipse cx="12" cy="12" rx="4" ry="9.5" />
            <path d="M2.5 12h19" />
          </svg>
        )}
        <span>{selected?.[1] ?? placeholder}</span>
        {selected && routes?.size && !routes.has(code) ? <small>Estimate only</small> : null}
        <svg
          aria-hidden
          width="17"
          height="17"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        >
          <path d="m5 7.5 5 5 5-5" />
        </svg>
      </button>
      {/* Hidden values are excluded from constraint validation. Redirect the empty field to the visible trigger. */}
      {required && !code && !disabled && (
        <input
          className="ob-country-required"
          tabIndex={-1}
          aria-hidden
          required
          value=""
          onChange={() => {}}
          onInvalid={(e) => {
            e.preventDefault();
            setInvalid(true);
            const first = e.currentTarget.form?.querySelector(
              "input:invalid,select:invalid,textarea:invalid",
            );
            if (!first || first === e.currentTarget) trigger.current?.focus();
          }}
        />
      )}
      {invalid && !code && (
        <span role="alert" className="ob-country-error">
          Select a country to continue.
        </span>
      )}
      {host &&
        open &&
        createPortal(
          <div ref={menu} className="ob-country-menu">
            <div className="ob-country-search">
              <svg
                aria-hidden
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="10.5" cy="10.5" r="7" />
                <path d="m16 16 5 5" />
              </svg>
              <input
                ref={search}
                type="search"
                role="combobox"
                aria-label="Search countries"
                autoComplete="off"
                spellCheck={false}
                aria-expanded="true"
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={rows[active] ? optionId(active) : undefined}
                placeholder={postcodeMatches ? "Country, code or postcode" : "Search by name or code"}
                value={query}
                onChange={(e) => {
                  e.stopPropagation();
                  setQuery(e.target.value);
                  setActive(0);
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === "Tab") {
                    close();
                    return;
                  }
                  if (e.key === "Escape") close();
                  else if (e.key === "Enter") {
                    if (rows[active]) close(rows[active][0]);
                  } else if (e.key === "ArrowDown")
                    setActive(Math.min(active + 1, Math.max(0, rows.length - 1)));
                  else if (e.key === "ArrowUp") setActive(Math.max(0, active - 1));
                  else if (e.key === "Home" && !query) setActive(0);
                  else if (e.key === "End" && !query) setActive(Math.max(0, rows.length - 1));
                  else return;
                  e.stopPropagation();
                  e.preventDefault();
                }}
              />
            </div>
            <ul ref={list} role="listbox" id={listId} aria-label="Countries" tabIndex={-1}>
              {rows.map(([cc, text], index) => (
                <li
                  role="option"
                  id={optionId(index)}
                  key={cc}
                  aria-selected={cc === code}
                  data-active={index === active}
                  data-divider={shipping && destinations?.count === index && index > 0 || undefined}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => close(cc)}
                >
                  {cc && <Flag code={cc} />}
                  <span className="ob-country-name">{text}</span>
                  {routes?.size && cc ? <small>{routes.has(cc) ? "Routes" : "Estimate"}</small> : null}
                  {cc === code && <span aria-hidden>✓</span>}
                  <span className="ob-country-code" aria-hidden>
                    {cc}
                  </span>
                </li>
              ))}
            </ul>
            {!rows.length && <div role="status">No matching country. Try a name or two-letter code.</div>}
          </div>,
          host,
        )}
    </span>
  );
}
