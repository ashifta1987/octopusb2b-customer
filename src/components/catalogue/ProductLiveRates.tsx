"use client";

import type { TrialParcel } from "@/lib/shipping-parcel";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Flag } from "./DestinationPicker";
import { DUTY_CHIP, dutyLabel } from "@/lib/duty-terms";

type Parcel = TrialParcel & { postcode?: string };
export type LiveMarket = { country: string; label: string; parcel: Parcel | null; note?: string | null };
type Cheapest = { serviceName: string; priceMinor: number; daysMin: number | null; daysMax: number | null; dutyTerms?: "DDP" | "DAP" | null };
type Result = { status: number; services: number; cheapest: Cheapest | null };
type Phase = "idle" | "loading" | "ready" | "verification" | "limited" | "error";

const Ctx = createContext<{
  phase: Phase;
  results: Map<string, Result>;
  current: string;
  goodsCents: number | null;
  processingCents: number | null;
}>({ phase: "idle", results: new Map(), current: "", goodsCents: null, processingCents: null });

function usd(cents: number) {
  return `US$ ${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * One live-rate request for the whole product page: the current market (when
 * it has no published lane) plus the key markets a merchant compares. The
 * hero tile, destination bar, sticky bar and the markets table all read from
 * it, so the merchant sees one consistent live price everywhere.
 */
export function ProductLiveRates({ current, markets, goodsCents, processingCents, children }: {
  current: string;
  markets: LiveMarket[];
  goodsCents: number | null;
  processingCents: number | null;
  children: React.ReactNode;
}) {
  const items = useMemo(() => markets.filter((m) => m.parcel).map((m) => ({ id: m.country, parcel: m.parcel })), [markets]);
  const payload = useMemo(() => JSON.stringify({ items }), [items]);
  const [phase, setPhase] = useState<Phase>(items.length ? "loading" : "idle");
  const [results, setResults] = useState<Map<string, Result>>(new Map());

  useEffect(() => {
    if (!items.length) return;
    const ctl = new AbortController();
    setPhase("loading");
    (async () => {
      try {
        const res = await fetch("/api/shipping-trial/batch", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: payload, signal: ctl.signal,
        });
        if (ctl.signal.aborted) return;
        if (res.status === 403) { setPhase("verification"); return; }
        if (res.status === 429) { setPhase("limited"); return; }
        if (!res.ok) { setPhase("error"); return; }
        const { results } = (await res.json()) as { results: ({ id: string } & Result)[] };
        const map = new Map<string, Result>();
        for (const r of results ?? []) map.set(r.id, { status: r.status, services: r.services, cheapest: r.cheapest });
        setResults(map);
        setPhase("ready");
      } catch {
        if (!ctl.signal.aborted) setPhase("error");
      }
    })();
    return () => ctl.abort();
  }, [payload, items.length]);

  const value = useMemo(() => ({ phase, results, current, goodsCents, processingCents }), [phase, results, current, goodsCents, processingCents]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function useLanded(country: string) {
  const { phase, results, goodsCents, processingCents } = useContext(Ctx);
  const r = results.get(country);
  const live = phase === "ready" && r?.cheapest && goodsCents != null ? r.cheapest : null;
  return {
    phase,
    result: r ?? null,
    landed: live ? goodsCents! + (processingCents ?? 0) + live.priceMinor : null,
    live,
  };
}

/**
 * Live landed price for the current market, used where the page shows a
 * headline number. Renders the published figure when one is given, so the
 * same slot works for served and estimate-only markets.
 */
export function LiveHeadline({ published, size = "md", note }: {
  published: string | null;
  size?: "md" | "lg";
  note?: string | null;
}) {
  const { current } = useContext(Ctx);
  const { phase, landed, live } = useLanded(current);
  const cls = size === "lg" ? "text-[22px] leading-7" : "text-[17px] leading-6";
  if (published) return <span className={`${cls} font-bold tabular-nums text-heading`}>{published}</span>;
  if (landed != null) {
    const duty = dutyLabel(live?.dutyTerms);
    return (
      <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
        <span className={`${cls} font-bold tabular-nums text-heading`}>{usd(landed)}</span>
        <span className="rounded-full bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#1D4ED8]">Live</span>
        <span title={duty.long} className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${DUTY_CHIP[duty.tone]}`}>{duty.short}</span>
        {note && <span className="text-[11px] text-[#6B7280]">{note}</span>}
      </span>
    );
  }
  if (phase === "loading") return <span className={`inline-block h-6 w-24 animate-pulse rounded bg-[#E4E7EC] align-middle`} aria-label="Checking live price" />;
  return <span className={`${cls} font-bold tabular-nums text-heading`}>—</span>;
}

/** Caption under the headline: what the number is. */
export function LiveHeadlineSub({ published, fallback }: { published: string | null; fallback: string }) {
  const { current } = useContext(Ctx);
  const { phase, live } = useLanded(current);
  if (published) return <>{published}</>;
  if (live) return <>{live.daysMin != null && live.daysMax != null ? `${live.daysMin}–${live.daysMax} days · ` : ""}{live.serviceName}</>;
  if (phase === "verification") return <>verify your company for live prices</>;
  return <>{fallback}</>;
}

/** Live landed prices to the other key markets, one row each. */
export function LiveMarketsTable({ markets }: { markets: LiveMarket[] }) {
  const { phase, results, goodsCents, processingCents } = useContext(Ctx);
  const rows = markets.filter((m) => m.parcel);
  if (!rows.length) return null;
  const fixed = (goodsCents ?? 0) + (processingCents ?? 0);
  const status = {
    idle: "", loading: "Checking live carrier prices…",
    ready: "Live carrier prices · goods + Octopus processing + cheapest live service, per piece. Duties as marked per service.",
    verification: "Verify your company to see live prices.",
    limited: "Live prices paused for a minute (too many checks).",
    error: "Live prices unavailable right now.",
  }[phase];
  return (
    <section className="rounded-card border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 className="text-[15px] font-bold text-heading">Live prices to other markets</h2>
        <span aria-live="polite" className="text-[12px] text-[#6B7280]">{status}</span>
      </div>
      <div className="overflow-x-auto p-2">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-[#6B7280]">
              <th className="px-2 py-1.5 font-semibold">Country</th>
              <th className="px-2 py-1.5 font-semibold">Service</th>
              <th className="px-2 py-1.5 font-semibold">Transit</th>
              <th className="px-2 py-1.5 font-semibold">Duties</th>
              <th className="px-2 py-1.5 text-right font-semibold">Shipping</th>
              <th className="px-2 py-1.5 text-right font-semibold">Landed</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const r = results.get(m.country);
              const c = phase === "ready" ? r?.cheapest ?? null : null;
              return (
                <tr key={m.country} className="border-t border-line">
                  <td className="whitespace-nowrap px-2 py-2">
                    <span className="inline-flex items-center gap-2">
                      <Flag code={m.country} />
                      <span className="font-semibold text-heading">{m.label}</span>
                      {m.note && <span className="text-[11px] text-[#6B7280]">{m.note}</span>}
                    </span>
                  </td>
                  <td className="px-2 py-2 text-[#6B7280]">
                    {c ? <>{c.serviceName}{r && r.services > 1 ? <span className="text-[11px]"> · {r.services} services</span> : null}</> : phase === "loading" ? <span className="inline-block h-4 w-24 animate-pulse rounded bg-[#E4E7EC]" /> : "—"}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-[#6B7280]">{c && c.daysMin != null && c.daysMax != null ? `${c.daysMin}–${c.daysMax} days` : "—"}</td>
                  <td className="whitespace-nowrap px-2 py-2">
                    {c ? (() => { const d = dutyLabel(c.dutyTerms); return <span title={d.long} className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${DUTY_CHIP[d.tone]}`}>{d.short}</span>; })() : "—"}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{c ? usd(c.priceMinor) : "—"}</td>
                  <td className="px-2 py-2 text-right font-semibold tabular-nums text-heading">{c && goodsCents != null ? usd(fixed + c.priceMinor) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
