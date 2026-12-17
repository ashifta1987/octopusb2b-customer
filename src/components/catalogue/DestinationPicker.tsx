"use client";

import {
  COUNTRY_COOKIE,
  DESTINATION_COOKIE_MAX_AGE,
  POSTCODE_COOKIE,
  cleanPostcode,
  postcodeCountries,
} from "@/lib/destination-memory";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";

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

/** Small raster flag from flagcdn, with the ISO code as the fallback. */
export function Flag({ code, className = "" }: { code: string; className?: string }) {
  const [broken, setBroken] = useState(false);
  const cc = code.toLowerCase();
  if (broken || !/^[a-z]{2}$/.test(cc)) {
    return (
      <span
        aria-hidden
        className={`inline-flex h-[15px] w-5 shrink-0 items-center justify-center rounded-[2px] bg-[#E4E7EC] text-[8px] font-bold text-[#6B7280] ${className}`}
      >
        {code.toUpperCase()}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://flagcdn.com/w40/${cc}.png`}
      srcSet={`https://flagcdn.com/w80/${cc}.png 2x`}
      width={20}
      height={15}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setBroken(true)}
      className={`h-[15px] w-5 shrink-0 rounded-[2px] object-cover shadow-[0_0_0_1px_rgba(0,0,0,0.08)] ${className}`}
    />
  );
}

/**
 * Destination chooser for the dropship catalogue: a searchable country list
 * with flags and a postcode box beside it. Typing a country name, an ISO code
 * or a postcode filters the list; postcodes also lift the countries that use
 * that format to the top. The choice is written to the URL (so the server
 * re-prices) and to a cookie (so the next page opens on the same market).
 */
export function DestinationPicker({
  current,
  options,
  postcode: initialPostcode = "",
  showPostcode = true,
  label = "Ship to",
  compact = false,
}: {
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

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [postcode, setPostcode] = useState(initialPostcode);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const selected = options.find((o) => o.country === current);

  const navigate = (country: string, pc: string) => {
    const params = new URLSearchParams(search?.toString() ?? "");
    params.set("country", country);
    const clean = cleanPostcode(pc);
    if (clean) params.set("postcode", clean);
    else params.delete("postcode");
    setDestinationCookie(COUNTRY_COOKIE, country);
    setDestinationCookie(POSTCODE_COOKIE, clean);
    startTransition(() => router.replace(`${pathname}?${params.toString()}`, { scroll: false }));
  };

  // Filtered list. A postcode-looking query puts its candidate countries first.
  const { rows, postcodeHit } = useMemo(() => {
    const q = query.trim();
    const byCode = postcodeCountries(q);
    const hitSet = new Set(byCode);
    const needle = q.toLowerCase();
    const textMatch = (o: DestinationOption) =>
      !needle || o.label.toLowerCase().includes(needle) || o.country.toLowerCase() === needle || o.country.toLowerCase().startsWith(needle);
    const matched = needle ? options.filter((o) => textMatch(o) || hitSet.has(o.country)) : options;
    const rank = (o: DestinationOption) => {
      const i = byCode.indexOf(o.country);
      return i === -1 ? 1000 : i;
    };
    // Postcode hits first; otherwise markets with a published route before the
    // estimate-only ones, so the one real option is never buried among 248 others.
    const sorted = byCode.length
      ? [...matched].sort((a, b) => rank(a) - rank(b))
      : [...matched].sort((a, b) => Number(b.hasRoutes) - Number(a.hasRoutes));
    return { rows: sorted, postcodeHit: byCode.length > 0 && matched.some((o) => hitSet.has(o.country)) };
  }, [options, query]);

  useEffect(() => setActive(0), [query, open]);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    const t = setTimeout(() => inputRef.current?.focus(), 0);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
      clearTimeout(t);
    };
  }, [open]);

  // Keep the active row in view while arrowing.
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (o: DestinationOption) => {
    setOpen(false);
    // A postcode typed into the search box becomes the postcode for the pick.
    const typedPostcode = postcodeCountries(query).includes(o.country) ? query.trim() : postcode;
    if (typedPostcode !== postcode) setPostcode(typedPostcode);
    setQuery("");
    if (o.country !== current || typedPostcode !== initialPostcode) navigate(o.country, typedPostcode);
  };

  const commitPostcode = () => {
    const clean = cleanPostcode(postcode);
    if (clean !== postcode) setPostcode(clean);
    if (clean !== cleanPostcode(initialPostcode)) navigate(current, clean);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(rows.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const o = rows[active];
      if (o) choose(o);
    } else if (e.key === "Home") {
      setActive(0);
    } else if (e.key === "End") {
      setActive(rows.length - 1);
    }
  };

  const h = compact ? "h-9" : "h-10";

  return (
    <div ref={rootRef} className="flex w-full min-w-0 flex-wrap items-end gap-2">
      <div className="relative min-w-0 flex-[2_1_220px]">
        <span className="mb-1 block text-[11px] font-semibold text-heading">{label}</span>
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          disabled={pending}
          onClick={() => setOpen((v) => !v)}
          className={`flex ${h} w-full items-center gap-2 rounded-control border border-[#CBD2DC] bg-white px-2.5 text-left text-[13px] text-heading hover:border-[#9FB0CC] disabled:opacity-60`}
        >
          {selected ? <Flag code={selected.country} /> : null}
          <span className="min-w-0 flex-1 truncate">
            {selected ? selected.label : current}
            {selected && !selected.hasRoutes && options.some((o) => o.hasRoutes) && <span className="ml-1.5 text-[11px] font-normal text-[#6B7280]">estimate only</span>}
          </span>
          {pending ? (
            <span className="text-[11px] text-[#6B7280]">Loading…</span>
          ) : (
            <svg aria-hidden width="14" height="14" viewBox="0 0 20 20" className="shrink-0 text-[#6B7280]">
              <path d="M5 7.5 10 12.5 15 7.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>

        {open && (
          <div className="absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-card border border-line bg-white shadow-[0_12px_32px_rgba(16,37,70,0.16)]">
            <div className="border-b border-line p-2">
              <input
                ref={inputRef}
                type="search"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={open}
                aria-controls={listId}
                aria-activedescendant={rows[active] ? `${listId}-${rows[active].country}` : undefined}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Search country, code or postcode"
                autoComplete="off"
                spellCheck={false}
                className="h-9 w-full rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]"
              />
              {postcodeHit && (
                <p className="mt-1.5 px-0.5 text-[11px] text-[#6B7280]">
                  Looks like a postcode. Countries using that format are listed first; picking one keeps the postcode.
                </p>
              )}
            </div>
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label="Destination country"
              className="max-h-72 overflow-y-auto overscroll-contain py-1"
            >
              {rows.length === 0 && <li className="px-3 py-2 text-[12px] text-[#6B7280]">No country matches “{query}”.</li>}
              {rows.map((o, i) => {
                const on = o.country === current;
                const hot = i === active;
                const mixed = rows.some((r) => r.hasRoutes) && rows.some((r) => !r.hasRoutes);
                const groupStart = !postcodeHit && mixed && (i === 0 || rows[i - 1].hasRoutes !== o.hasRoutes);
                return (
                  <li
                    key={o.country}
                    id={`${listId}-${o.country}`}
                    data-group={groupStart ? (o.hasRoutes ? "Published routes" : "All destinations · estimate only") : undefined}
                    role="option"
                    aria-selected={on}
                    data-index={i}
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(o)}
                    className={`flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-[13px] ${
                      hot ? "bg-[#F1F5FB]" : ""
                    } ${on ? "font-semibold text-heading" : "text-heading"} ${
                      groupStart ? "mt-1 border-t border-line pt-6 first:mt-0 first:border-t-0 first:pt-6 relative before:absolute before:left-3 before:top-1.5 before:text-[10px] before:font-semibold before:uppercase before:tracking-wide before:text-[#6B7280] before:content-[attr(data-group)]" : ""
                    }`}
                  >
                    <Flag code={o.country} />
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    <span className="font-mono text-[11px] text-[#6B7280]">{o.country}</span>
                    {options.some((x) => x.hasRoutes) && (o.hasRoutes ? (
                      <span className="rounded-full bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#047857]">
                        Routes
                      </span>
                    ) : (
                      <span className="rounded-full bg-[#F3F4F6] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
                        Estimate
                      </span>
                    ))}
                    {on && (
                      <svg aria-hidden width="14" height="14" viewBox="0 0 20 20" className="text-primary">
                        <path d="m4 10.5 4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="border-t border-line px-3 py-1.5 text-[11px] text-[#6B7280]">
              Your choice is remembered for the whole catalogue.
            </p>
          </div>
        )}
      </div>

      {showPostcode && (
        <label className="min-w-0 flex-[1_1_120px]">
          <span className="mb-1 block text-[11px] font-semibold text-heading">Postcode</span>
          <input
            inputMode="text"
            autoComplete="postal-code"
            maxLength={20}
            value={postcode}
            placeholder="Optional"
            disabled={pending}
            onChange={(e) => setPostcode(e.target.value)}
            onBlur={commitPostcode}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitPostcode();
              }
            }}
            className={`${h} w-full rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px] uppercase placeholder:normal-case disabled:opacity-60`}
          />
        </label>
      )}
    </div>
  );
}
