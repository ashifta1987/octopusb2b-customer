"use client";

import { COUNTRY_COOKIE, DEFAULT_COUNTRY } from "@/lib/destination-memory";
import { Flag, setDestinationCookie, type DestinationOption } from "./DestinationPicker";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useId, useMemo, useRef, useState, useTransition } from "react";

/** Markets most merchants sell to; shown as one-tap chips above the full list. */
const POPULAR = ["GB", "US", "AE", "DE", "FR", "AU", "CA", "SA", "IN", "NL"];

/**
 * First-visit destination prompt for the dropship catalogue.
 *
 * Shown only when the merchant has no remembered destination yet. One tap
 * saves the choice (same cookie the "Ships to" picker writes) and re-prices
 * the page, so they never hunt for the picker on their first visit and never
 * see this again. Closing without a choice keeps the UK default and also
 * saves it, so the prompt does not nag.
 */
export function DestinationOnboarding({
  options,
  defaultCountry = DEFAULT_COUNTRY,
}: {
  options: DestinationOption[];
  defaultCountry?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(true);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const titleId = useId();
  const listId = useId();

  const byCode = useMemo(() => new Map(options.map((o) => [o.country, o])), [options]);
  const popular = POPULAR.map((c) => byCode.get(c)).filter((o): o is DestinationOption => !!o);
  const fallback = byCode.get(defaultCountry) ?? options[0];

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matched = needle
      ? options.filter((o) => o.label.toLowerCase().includes(needle) || o.country.toLowerCase().startsWith(needle))
      : options;
    return [...matched].sort((a, b) => Number(b.hasRoutes) - Number(a.hasRoutes));
  }, [options, query]);

  useEffect(() => setActive(0), [query]);

  // Lock scroll, focus the search box, close on Escape.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (country: string) => {
    setDestinationCookie(COUNTRY_COOKIE, country);
    setOpen(false);
    const params = new URLSearchParams(search?.toString() ?? "");
    params.set("country", country);
    startTransition(() => router.replace(`${pathname}?${params.toString()}`, { scroll: false }));
  };

  // Closing counts as accepting the default, so the prompt is shown once only.
  const dismiss = () => {
    if (fallback) setDestinationCookie(COUNTRY_COOKIE, fallback.country);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(rows.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); const o = rows[active]; if (o) choose(o.country); }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-[#0B1F3A]/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
      onMouseDown={(e) => { if (e.target === e.currentTarget) dismiss(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[92dvh] w-full max-w-[560px] flex-col overflow-hidden rounded-t-[16px] bg-white shadow-[0_24px_64px_rgba(10,25,50,0.35)] sm:rounded-[16px]"
      >
        <div className="bg-navy px-5 pb-4 pt-5 text-white">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#A8C8EB]">Dropship catalogue</div>
              <h2 id={titleId} className="mt-1 text-[20px] font-bold leading-6 tracking-tight">Where will you ship to?</h2>
              <p className="mt-1.5 text-[13px] leading-5 text-[#D1D9E6]">
                Live prices and delivery times depend on the destination. Pick once — we remember it, and you can change it any time from “Ships to”.
              </p>
            </div>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Close and use the default destination"
              className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#D1D9E6] hover:bg-white/10 hover:text-white"
            >
              <svg aria-hidden width="16" height="16" viewBox="0 0 20 20"><path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
          </div>
        </div>

        <div className="border-b border-line p-4">
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={rows[active] ? `${listId}-${rows[active].country}` : undefined}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search country or code"
            autoComplete="off"
            spellCheck={false}
            className="h-11 w-full rounded-control border border-[#CBD2DC] bg-white px-3 text-[15px] focus:border-[#102e54] focus:shadow-[0_0_0_3px_#E3ECF8] focus:outline-none"
          />
          {!query && popular.length > 0 && (
            <div className="mt-3">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">Popular</div>
              <div className="flex flex-wrap gap-1.5">
                {popular.map((o) => (
                  <button
                    key={o.country}
                    type="button"
                    disabled={pending}
                    onClick={() => choose(o.country)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#CBD2DC] bg-white pl-2 pr-2.5 text-[12px] font-semibold text-heading hover:border-[#102e54] hover:bg-[#F5F8FF] disabled:opacity-60"
                  >
                    <Flag code={o.country} /> {o.label}
                    {o.hasRoutes && <span aria-label="published routes" className="h-1.5 w-1.5 rounded-full bg-[#059669]" />}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <ul ref={listRef} id={listId} role="listbox" aria-label="All destinations" className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1">
          {rows.length === 0 && <li className="px-5 py-3 text-[13px] text-[#6B7280]">No country matches “{query}”.</li>}
          {rows.map((o, i) => {
            const groupStart = !query && (i === 0 || rows[i - 1].hasRoutes !== o.hasRoutes) && rows.some((r) => r.hasRoutes) && rows.some((r) => !r.hasRoutes);
            return (
              <Fragment key={o.country}>
                {groupStart && (
                  <li role="presentation" className="px-5 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
                    {o.hasRoutes ? "Published routes" : "All destinations · estimate only"}
                  </li>
                )}
                <li
                  id={`${listId}-${o.country}`}
                  role="option"
                  aria-selected={i === active}
                  data-index={i}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(o.country)}
                  className={`flex cursor-pointer items-center gap-3 px-5 py-2 text-[14px] text-heading ${i === active ? "bg-[#F1F5FB]" : ""}`}
                >
                  <Flag code={o.country} />
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  <span className="font-mono text-[11px] text-[#6B7280]">{o.country}</span>
                  {options.some((x) => x.hasRoutes) && (o.hasRoutes ? (
                    <span className="rounded-full bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#047857]">Routes</span>
                  ) : (
                    <span className="rounded-full bg-[#F3F4F6] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">Estimate</span>
                  ))}
                </li>
              </Fragment>
            );
          })}
        </ul>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-[#FAFBFD] px-4 py-3">
          <span className="text-[12px] text-[#6B7280]">
            {pending ? "Updating prices…" : "Live carrier prices for every destination."}
          </span>
          {fallback && (
            <button
              type="button"
              disabled={pending}
              onClick={() => choose(fallback.country)}
              className="inline-flex h-9 items-center gap-1.5 rounded-button border border-[#CBD2DC] bg-white px-3 text-[13px] font-semibold text-heading hover:border-navy disabled:opacity-60"
            >
              <Flag code={fallback.country} /> Continue with {fallback.label}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
