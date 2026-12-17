"use client";

import { needsPostcode, validPostcode, type TrialParcel } from "@/lib/shipping-parcel";
import { useState, useEffect, useId } from "react";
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
  const [raw, setRaw] = useState("");
  const lane = lanes.find((l) => l.key === picked) ?? lanes[0];

  const retail = /^\d+(?:[.,]\d{0,2})?$/.test(raw.trim()) ? Math.round(Number(raw.trim().replace(",", ".")) * 100) : NaN;
  const validRetail = Number.isSafeInteger(retail) && retail > 0;
  const landed = lane?.landedCents ?? null;
  const margin = validRetail && landed != null ? retail - landed : null;
  const marginPct = margin != null && validRetail ? Math.round((margin / retail) * 100) : null;
  const noHandling = lanes.some((l) => l.handlingDaysMin == null);

  // Suggested price points so the merchant has a starting point: 2× and 3× landed.
  const suggestions = landed != null ? [2, 2.5, 3].map((m) => Math.ceil((landed * m) / 100) * 100) : [];

  if (lanes.length === 0) return null;

  const tone =
    margin == null ? "neutral" : margin < 0 ? "loss" : (marginPct ?? 0) < 20 ? "thin" : (marginPct ?? 0) < 40 ? "ok" : "good";
  const toneText = { neutral: "text-heading", loss: "text-[#B91C1C]", thin: "text-[#B45309]", ok: "text-heading", good: "text-[#047857]" }[tone];
  const toneBar = { neutral: "bg-[#CBD2DC]", loss: "bg-[#DC2626]", thin: "bg-[#F59E0B]", ok: "bg-[#2563EB]", good: "bg-[#059669]" }[tone];
  const toneLabel = { neutral: "Enter a price to see your margin", loss: "Below landed cost", thin: "Thin margin", ok: "Healthy margin", good: "Strong margin" }[tone];

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label={`Shipping lanes to ${countryLabel}`} className="grid gap-2">
        {lanes.map((l) => {
          const on = l.key === picked;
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

      {noHandling && (
        <p className="text-[12px] text-[#6B7280]">
          Transit is carrier time after the parcel leaves Foshan. Warehouse dispatch time is not in these figures yet,
          so add your own packing days before you quote a date to a buyer.
        </p>
      )}

      {/* Profit block */}
      <div className="overflow-hidden rounded-card border border-line">
        <div className="grid @min-[560px]/workspace:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="border-b border-line bg-[#FAFBFD] p-4 @min-[560px]/workspace:border-b-0 @min-[560px]/workspace:border-r">
            <label htmlFor="rp" className="block text-[12px] font-semibold text-heading">
              Your selling price
            </label>
            <div className="mt-1.5 flex h-11 items-center rounded-control border border-[#CBD2DC] bg-white focus-within:border-[#102e54] focus-within:shadow-[0_0_0_3px_#E3ECF8]">
              <span className="shrink-0 whitespace-nowrap pl-3 text-[13px] font-semibold text-[#6B7280]">US$</span>
              <input
                id="rp"
                inputMode="decimal"
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
                placeholder="19.00"
                className="h-full w-full min-w-0 bg-transparent px-2 text-[17px] font-bold tabular-nums text-heading outline-none placeholder:font-normal placeholder:text-[#9CA3AF]"
              />
            </div>
            {suggestions.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[#6B7280]">Try</span>
                {suggestions.map((c, i) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setRaw((c / 100).toFixed(2))}
                    className="rounded-full border border-[#CBD2DC] bg-white px-2 py-0.5 text-[11px] font-semibold text-heading hover:border-[#102e54]"
                  >
                    {usd(c)} <span className="font-normal text-[#6B7280]">· {[2, 2.5, 3][i]}×</span>
                  </button>
                ))}
              </div>
            )}
            {raw.trim() && !validRetail && (
              <p role="alert" className="mt-2 text-[12px] text-red-700">Enter a positive price with up to two decimal places.</p>
            )}
          </div>

          <div aria-live="polite" className="p-4">
            <div className="text-[12px] text-[#6B7280]">
              {lane?.label} to {countryLabel} · landed {landed != null ? usd(landed) : "—"}
            </div>
            <div className={`mt-1 flex flex-wrap items-baseline gap-x-2 ${toneText}`}>
              <span className="text-[26px] font-bold leading-8 tabular-nums">{margin != null ? usd(margin) : "—"}</span>
              <span className="text-[15px] font-semibold tabular-nums">{marginPct != null ? `${marginPct}%` : ""}</span>
              <span className="text-[11px] font-normal text-[#6B7280]">profit per piece · margin</span>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#EEF1F5]">
              <div
                className={`h-full rounded-full ${toneBar}`}
                style={{ width: `${margin == null ? 0 : Math.max(4, Math.min(100, Math.max(0, marginPct ?? 0)))}%` }}
              />
            </div>
            <div className={`mt-1.5 text-[12px] font-medium ${toneText}`}>{toneLabel}</div>
            {margin != null && margin < 0 && (
              <p className="mt-1 text-[12px] text-[#B91C1C]">
                You lose {usd(Math.abs(margin))} on every piece at this price.
              </p>
            )}
          </div>
        </div>
      </div>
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
