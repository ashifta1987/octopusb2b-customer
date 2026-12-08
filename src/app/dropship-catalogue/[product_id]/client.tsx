"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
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
        {pending ? "Adding…" : "Push to store"}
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

/**
 * Margin preview against the landed cost of each route. Local arithmetic only:
 * saving a pricing rule is ds_pricing_save, which belongs to My dropship store.
 */
export function MarginPreview({ routes }: { routes: { country: string; landedCents: number }[] }) {
  const [raw, setRaw] = useState("");
  const retail = Math.round(Number.parseFloat(raw.replace(/[^\d.]/g, "")) * 100);
  const valid = Number.isFinite(retail) && retail > 0;
  return (
    <div className="flex flex-wrap gap-4">
      <div>
        <label htmlFor="rp" className="block text-[11px] text-[#6B7280]">
          Retail price (US$)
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
      <div className="min-w-0 flex-1 space-y-1.5">
        {routes.map((r) => {
          const margin = retail - r.landedCents;
          return (
            <div key={r.country} className="flex justify-between gap-3 text-[13px]">
              <span className="text-[#6B7280]">
                {r.country}, landed {usd(r.landedCents)}
              </span>
              <span className={`font-semibold tabular-nums ${valid && margin < 0 ? "text-[#B91C1C]" : "text-heading"}`}>
                {valid ? `${usd(margin)} · ${Math.round((margin / retail) * 100)}%` : "—"}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
