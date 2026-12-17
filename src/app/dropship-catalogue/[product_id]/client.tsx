"use client";

import { useState } from "react";
import PriceChecker from "@/components/catalogue/PriceChecker";
import { DUTY_CHIP, dutyLabel } from "@/lib/duty-terms";
function usd(cents: number) {
  return `US$ ${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export type LaneRow = {
  key: string;
  label: string;
  /** DDP, DAP or null (not confirmed); dutyPaid stays for callers that only know DDP. */
  dutyTerms?: "DDP" | "DAP" | null;
  landedCents: number | null;
  productCents: number | null;
  processingCents: number | null;
  shippingCents: number | null;
  daysMin: number | null;
  daysMax: number | null;
  handlingDaysMin: number | null;
  handlingDaysMax: number | null;
  dutyPaid: boolean;
  cheapest: boolean;
  fastest: boolean;
};

function transitLabel(r: LaneRow) {
  if (r.daysMin == null || r.daysMax == null) return "—";
  return `${r.daysMin} to ${r.daysMax} days`;
}

function doorLabel(r: LaneRow) {
  if (r.daysMin == null || r.daysMax == null) return null;
  const lo = r.daysMin + (r.handlingDaysMin ?? 0);
  const hi = r.daysMax + (r.handlingDaysMax ?? 0);
  return `${lo} to ${hi} days`;
}

/**
 * Lane chooser plus margin preview, together because the margin has to follow
 * the lane the merchant picked. Cheapest lane is selected on load, which is
 * what every other catalogue does; the merchant can override.
 */
export function LandedPanel({ lanes, countryLabel }: { lanes: LaneRow[]; countryLabel: string }) {
  const initial = lanes.find((l) => l.cheapest)?.key ?? lanes[0]?.key ?? "";
  const [picked, setPicked] = useState(initial);
  const lane = lanes.find((l) => l.key === picked) ?? lanes.find(l => l.cheapest) ?? lanes[0];
  if (!lane) return null;

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label={`Shipping lanes to ${countryLabel}`} className="grid gap-2">
        {lanes.map((l) => {
          const on = l.key === lane.key;
          return (
            <label
              key={l.key}
              className={`group relative flex cursor-pointer items-stretch gap-3 rounded-card border p-3 transition-shadow ${
                on ? "border-[#102e54] bg-white shadow-[0_0_0_3px_#E3ECF8]" : "border-line bg-white hover:border-[#9FB0CC]"
              }`}
            >
              <input
                type="radio"
                name="lane"
                value={l.key}
                checked={on}
                onChange={() => setPicked(l.key)}
                className="sr-only"
              />
              <span
                aria-hidden
                className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                  on ? "border-[#102e54]" : "border-[#CBD2DC] group-hover:border-[#9FB0CC]"
                }`}
              >
                {on && <span className="h-2 w-2 rounded-full bg-[#102e54]" />}
              </span>

              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[14px] font-semibold text-heading">{l.label}</span>
                  {l.cheapest && lanes.length > 1 && <Tag tone="green">Cheapest</Tag>}
                  {l.fastest && lanes.length > 1 && <Tag tone="blue">Fastest</Tag>}
                  {(() => { const d = dutyLabel(l.dutyTerms ?? (l.dutyPaid ? "DDP" : null)); return <span title={d.long} className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${DUTY_CHIP[d.tone]}`}>{d.short}</span>; })()}
                </span>
                <span className="mt-2 grid max-w-[360px] grid-cols-3 gap-2 text-[12px] text-[#6B7280]">
                  <span className="min-w-0"><span className="block text-[10px] uppercase tracking-wide">Goods</span><b className="font-semibold text-heading tabular-nums">{l.productCents != null ? usd(l.productCents) : "—"}</b></span>
                  <span className="min-w-0"><span className="block text-[10px] uppercase tracking-wide">Processing</span><b className="font-semibold text-heading tabular-nums">{l.processingCents != null ? usd(l.processingCents) : "—"}</b></span>
                  <span className="min-w-0"><span className="block text-[10px] uppercase tracking-wide">Shipping</span><b className="font-semibold text-heading tabular-nums">{l.shippingCents != null ? usd(l.shippingCents) : "—"}</b></span>
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#6B7280]">
                  <span className="inline-flex items-center gap-1">
                    <ClockIcon /> Transit {transitLabel(l)}
                  </span>
                  {l.handlingDaysMin != null && l.handlingDaysMax != null ? (
                    <>
                      <span>Dispatch {l.handlingDaysMin} to {l.handlingDaysMax} days</span>
                      <span className="font-semibold text-heading">At the door {doorLabel(l)}</span>
                    </>
                  ) : (
                    <span>after dispatch</span>
                  )}
                </span>
              </span>

              <span className="flex shrink-0 flex-col items-end justify-center text-right">
                <span className="text-[19px] font-bold leading-6 text-heading tabular-nums">
                  {l.landedCents != null ? usd(l.landedCents) : "—"}
                </span>
                <span className="text-[11px] text-[#6B7280]">landed · per piece</span>
              </span>
            </label>
          );
        })}
      </div>

      <PriceChecker landed={lane.landedCents} />
    </div>
  );
}

function Tag({ tone, children }: { tone: "green" | "blue" | "violet"; children: React.ReactNode }) {
  const c = {
    green: "bg-[#ECFDF5] text-[#047857]",
    blue: "bg-[#EFF6FF] text-[#1D4ED8]",
    violet: "bg-[#F5F3FF] text-[#6D28D9]",
  }[tone];
  return <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${c}`}>{children}</span>;
}

function ClockIcon() {
  return (
    <svg aria-hidden width="12" height="12" viewBox="0 0 20 20" className="text-[#9CA3AF]">
      <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10 5.5V10l3 2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
