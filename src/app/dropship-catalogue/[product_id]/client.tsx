"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { pushToStore, type ActionState } from "./actions";

export function PushButton({ productId }: { productId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(pushToStore, null);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="product_id" value={productId} />
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-9 items-center rounded-button bg-primary px-[13px] text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
      >
        {pending ? "Adding…" : "Add to import list"}
      </button>
      {state && (
        <p role="status" className={`text-[12px] ${state.ok ? "text-[#166534]" : "text-[#854D0E]"}`}>
          {state.message}{" "}
          {state.ok && (
            <Link href="/dropship" className="font-semibold text-primary">
              Open My dropship store
            </Link>
          )}
        </p>
      )}
    </form>
  );
}

function usd(cents: number) {
  return `US$ ${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export type LaneRow = {
  key: string;
  label: string;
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
 *
 * All arithmetic is local. Saving a pricing rule is ds_pricing_save, which
 * belongs to My dropship store, not to this page.
 */
export function LandedPanel({ lanes, countryLabel }: { lanes: LaneRow[]; countryLabel: string }) {
  const initial = lanes.find((l) => l.cheapest)?.key ?? lanes[0]?.key ?? "";
  const [picked, setPicked] = useState(initial);
  const [raw, setRaw] = useState("");
  const lane = lanes.find((l) => l.key === picked) ?? lanes[0];

  const retail = Math.round(Number.parseFloat(raw.replace(/[^\d.]/g, "")) * 100);
  const validRetail = Number.isFinite(retail) && retail > 0;
  const landed = lane?.landedCents ?? null;
  const margin = validRetail && landed != null ? retail - landed : null;
  const marginPct = margin != null && validRetail ? Math.round((margin / retail) * 100) : null;
  const noHandling = lanes.some((l) => l.handlingDaysMin == null);

  if (lanes.length === 0) return null;

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label={`Shipping lanes to ${countryLabel}`} className="space-y-2">
        {lanes.map((l) => {
          const on = l.key === picked;
          return (
            <label
              key={l.key}
              className={`flex cursor-pointer items-start gap-3 rounded-card border p-3 transition-colors ${
                on ? "border-primary bg-[#F5F8FF]" : "border-line bg-white hover:border-[#9FB0CC]"
              }`}
            >
              <input
                type="radio"
                name="lane"
                value={l.key}
                checked={on}
                onChange={() => setPicked(l.key)}
                className="mt-1 h-4 w-4 accent-[#1D4ED8]"
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[13px] font-semibold text-heading">{l.label}</span>
                  {l.cheapest && lanes.length > 1 && (
                    <span className="rounded-full bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#047857]">
                      Cheapest
                    </span>
                  )}
                  {l.fastest && lanes.length > 1 && (
                    <span className="rounded-full bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#1D4ED8]">
                      Fastest
                    </span>
                  )}
                  {l.dutyPaid && (
                    <span className="rounded-full bg-[#F5F3FF] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#6D28D9]">
                      Duty paid
                    </span>
                  )}
                </span>
                <span className="mt-1 block text-[12px] text-[#6B7280]">
                  Goods {l.productCents != null ? usd(l.productCents) : "—"} · processing{" "}
                  {l.processingCents != null ? usd(l.processingCents) : "—"} · shipping{" "}
                  {l.shippingCents != null ? usd(l.shippingCents) : "—"}
                </span>
                <span className="mt-0.5 block text-[12px] text-[#6B7280]">
                  Transit {transitLabel(l)}
                  {l.handlingDaysMin != null && l.handlingDaysMax != null
                    ? ` · dispatch ${l.handlingDaysMin} to ${l.handlingDaysMax} days · at the door ${doorLabel(l)}`
                    : " after dispatch"}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-[17px] font-bold text-heading tabular-nums">
                  {l.landedCents != null ? usd(l.landedCents) : "—"}
                </span>
                <span className="block text-[11px] text-[#6B7280]">landed, per piece</span>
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

      <div className="rounded-card border border-line bg-[#FAFBFD] p-3">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor="rp" className="block text-[11px] text-[#6B7280]">
              Your retail price (US$)
            </label>
            <input
              id="rp"
              inputMode="decimal"
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              placeholder="19.00"
              className="mt-1 h-9 w-32 rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px] tabular-nums"
            />
          </div>
          <div className="min-w-0 flex-1 text-[13px]">
            <div className="text-[#6B7280]">
              {lane?.label} to {countryLabel}, landed {landed != null ? usd(landed) : "—"}
            </div>
            <div
              className={`text-[17px] font-bold tabular-nums ${
                margin != null && margin < 0 ? "text-[#B91C1C]" : "text-heading"
              }`}
            >
              {margin != null ? `${usd(margin)} · ${marginPct}%` : "—"}
              <span className="ml-1.5 text-[11px] font-normal text-[#6B7280]">margin per piece</span>
            </div>
          </div>
        </div>
        {margin != null && margin < 0 && (
          <p className="mt-2 text-[12px] text-[#B91C1C]">
            This retail price is below landed cost. You lose {usd(Math.abs(margin))} on every piece.
          </p>
        )}
      </div>
    </div>
  );
}


/**
 * Destination picker. Changing the select navigates straight away, so there is
 * no second click on a "Show" button. Markets the product cannot reach yet are
 * still listed and labelled, so the merchant sees every market on their
 * account rather than only the served ones.
 */
export function CountryPicker({
  current,
  options,
}: {
  current: string;
  options: { country: string; label: string; hasRoutes: boolean }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="pc" className="text-[12px] font-semibold text-heading">
        Selling to
      </label>
      <select
        id="pc"
        name="country"
        value={current}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          startTransition(() => router.push(`${pathname}?country=${encodeURIComponent(next)}`));
        }}
        className="h-9 rounded-control border border-[#CBD2DC] bg-white px-2 text-[13px] disabled:opacity-60"
      >
        {options.map((o) => (
          <option key={o.country} value={o.country}>
            {o.label}
            {o.hasRoutes ? "" : " — no route yet"}
          </option>
        ))}
      </select>
      <span aria-live="polite" className="text-[12px] text-[#6B7280]">
        {pending ? "Loading…" : ""}
      </span>
    </div>
  );
}
