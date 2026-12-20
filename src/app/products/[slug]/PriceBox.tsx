"use client";

import {measureCart} from "@/lib/quality";
import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { addToQuoteList, type ActionState } from "./actions";

type Tier = { min_qty: number; cents: number };

function usd(cents: number) {
  return `US$ ${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Tier price for a quantity: the highest tier whose minimum the quantity reaches. */
function priceFor(tiers: Tier[], qty: number): number | null {
  let hit: Tier | null = null;
  for (const t of tiers) if (qty >= t.min_qty && (!hit || t.min_qty > hit.min_qty)) hit = t;
  return hit?.cents ?? null;
}

export function PriceBox({
  guest,
  productId,
  tiers,
  moq,
  unit,
  fromCents,
}: {
  guest?: boolean;
  productId: string;
  tiers: Tier[];
  moq: number;
  unit: string;
  fromCents: number | null;
}) {
  const sorted = useMemo(() => [...tiers].sort((a, b) => a.min_qty - b.min_qty), [tiers]);
  const [raw, setRaw] = useState(String(Math.max(moq, 1)));
  const qty = /^\d{1,9}$/.test(raw.trim())?Number(raw):0;
  const unitCents = priceFor(sorted, qty);
  const [state, action, pending] = useActionState<ActionState, FormData>((state,form)=>measureCart(()=>addToQuoteList(state,form)), null);

  const lowest = sorted.length ? Math.min(...sorted.map((t) => t.cents)) : fromCents;

  return (
    <div>
      {lowest != null ? (
        <p className="text-[13px] text-[#374151]">
          From <strong className="text-[19px] text-heading">{usd(lowest)}</strong>{" "}
          <span className="text-[12px] text-[#6B7280]">per {unit.replace(/s$/, "")} · factory price</span>
        </p>
      ) : (
        <p className="text-[13px] font-semibold text-heading">Price on request</p>
      )}

      {sorted.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {sorted.map((t) => {
            const on = unitCents === t.cents && qty >= t.min_qty;
            return (
              <button
                key={t.min_qty}
                type="button"
                onClick={() => setRaw(String(t.min_qty))}
                aria-pressed={on}
                className={`rounded-control border px-3 py-2 text-left ${
                  on ? "border-primary bg-[#EFF5FF]" : "border-line bg-white hover:border-primary"
                }`}
              >
                <span className="block text-[11px] text-[#6B7280]">{t.min_qty.toLocaleString()}+</span>
                <span className="block text-[13px] font-semibold text-heading">{usd(t.cents)}</span>
              </button>
            );
          })}
        </div>
      )}

      <form onSubmit={guest ? e=>e.preventDefault() : undefined} action={action} className="mt-3">
        <input type="hidden" name="product_id" value={productId} />
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="qty" className="block text-[11px] text-[#6B7280]">
              Quantity ({unit})
            </label>
            <input
              id="qty"
              name="qty"
              inputMode="numeric"
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              className="mt-1 h-9 w-36 rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px] tabular-nums"
            />
          </div>
          <div>
            <div className="text-[11px] text-[#6B7280]">Product total</div>
            <div className="text-[15px] font-bold text-heading tabular-nums">
              {unitCents != null && qty > 0 ? usd(unitCents * qty) : "—"}
            </div>
          </div>
        </div>
        {lowest != null && (
          <p
            role="note"
            className="mt-3 rounded-control border border-[#F5D9A0] bg-[#FFF8E6] px-3 py-2 text-[12px] leading-[1.45] text-[#7A4B00]"
          >
            <strong className="font-semibold">Price is indicative.</strong> The unit price shown is approximate and
            varies with order quantity. Submit a Request for Quote (RFQ) to receive a confirmed, fair price for your order.
          </p>
        )}
        <p className="mt-2 text-[12px] text-[#6B7280]">
          {qty >= moq
            ? `At or above the factory minimum (${moq.toLocaleString()} ${unit}). Submit an RFQ to agree binding bulk pricing.`
            : `Below the factory minimum of ${moq.toLocaleString()} ${unit}. An MOQ pool lets you share a run with other buyers.`}
          {sorted.length > 0 && unitCents == null && qty > 0 && " No price tier covers this quantity — ask on the RFQ."}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link
            href={`/rfq?product=${encodeURIComponent(productId)}&qty=${qty || moq}`}
            className="inline-flex h-9 items-center rounded-button bg-primary px-[13px] text-[13px] font-semibold text-white hover:bg-primary-hover"
          >
            Apply for RFQ
          </Link>
          {!guest && <button
            type="submit"
            disabled={pending}
            className="inline-flex h-9 items-center rounded-button border border-[#CBD2DC] bg-white px-[13px] text-[13px] font-semibold text-[#374151] hover:bg-[#F8F9FB] disabled:opacity-60"
          >
            {pending ? "Adding…" : "Add to multi-product quote list"}
          </button>}
          {qty < moq && (
            <Link href="/pools" className="text-[12px] font-semibold text-primary">
              See open MOQ pools →
            </Link>
          )}
        </div>
        {state && (
          <p role="status" className={`mt-2 text-[12px] ${state.ok ? "text-[#166534]" : "text-[#854D0E]"}`}>
            {state.message}{" "}
            {state.ok && (
              <Link href="/cart" className="font-semibold text-primary">
                View quote list
              </Link>
            )}
          </p>
        )}
      </form>
    </div>
  );
}
