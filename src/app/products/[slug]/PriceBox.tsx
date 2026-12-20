"use client";

import styles from "./sourcing.module.css";
import { measureCart } from "@/lib/quality";
import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { addToQuoteList, type ActionState } from "./actions";

type Tier = { min_qty: number; cents: number };

function usd(cents: number) {
  return `US$ ${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Tier price for a quantity: the highest tier whose minimum the quantity reaches. */
function priceFor(tiers: Tier[], qty: number): Tier | null {
  let hit: Tier | null = null;
  for (const t of tiers) if (qty >= t.min_qty && (!hit || t.min_qty > hit.min_qty)) hit = t;
  return hit;
}

export function PriceBox({
  guest,
  productId,
  sampleHref,
  tiers,
  moq,
  unit,
  fromCents,
}: {
  guest?: boolean;
  productId: string;
  sampleHref: string;
  tiers: Tier[];
  moq: number;
  unit: string;
  fromCents: number | null;
}) {
  const sorted = useMemo(() => [...tiers].sort((a, b) => a.min_qty - b.min_qty), [tiers]);
  const [raw, setRaw] = useState(String(Math.max(moq, 1)));
  const qty = /^\d{1,9}$/.test(raw) ? Number(raw) : 0;
  const selectedTier = priceFor(sorted, qty);
  const unitCents = selectedTier?.cents;
  const total = unitCents != null && qty > 0 ? usd(unitCents * qty) : null;
  const [state, action, pending] = useActionState<ActionState, FormData>(
    (state, form) => measureCart(() => addToQuoteList(state, form)),
    null,
  );

  const lowest = sorted.length ? Math.min(...sorted.map((t) => t.cents)) : fromCents;

  const formatQuantity = (count: number) =>
    `${count.toLocaleString("en-US")} ${count === 1 && unit === "pcs" ? "pc" : unit}`;
  const min = formatQuantity(moq);
  return (
    <div>
      <div className={styles.summary}>
        <div>
          <span>{unitCents == null && lowest != null ? "From" : "Factory price"}</span>
          <strong>{lowest == null ? "On request" : usd(unitCents ?? lowest)}</strong>
          {lowest != null && <small> per {unit === "pcs" ? "pc" : unit}</small>}
        </div>
        <div>
          <span>Minimum order</span>
          <strong>{min}</strong>
        </div>
      </div>

      {(sorted.length > 1 || (sorted.length === 1 && sorted[0].min_qty !== moq)) && (
        <div className={styles.tiers} role="group" aria-label="Price tiers">
          {sorted.map((t) => (
            <button
              key={t.min_qty}
              type="button"
              onClick={() => setRaw(String(t.min_qty))}
              aria-pressed={selectedTier === t}
            >
              <span>{t.min_qty.toLocaleString("en-US")}+</span>
              <strong>{usd(t.cents)}</strong>
            </button>
          ))}
        </div>
      )}

      <form onSubmit={guest ? (e) => e.preventDefault() : undefined} action={action}>
        <input type="hidden" name="product_id" value={productId} />
        <div className={styles.quantity}>
          <label htmlFor="qty">
            Quantity ({unit})
            <input
              id="qty"
              name="qty"
              inputMode="numeric"
              required
              pattern="[0-9]{1,9}"
              enterKeyHint="done"
              aria-describedby="price-note"
              aria-invalid={!qty}
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
            />
          </label>
          <div>
            Estimated total
            <output htmlFor="qty">{total ?? (qty ? "On request" : "—")}</output>
          </div>
        </div>
        <div className={styles.notice} id="price-note">
          {!qty ? (
            <p role="alert">Enter a quantity from 1 to 999,999,999.</p>
          ) : (
            <>
              {qty < moq && (
                <p>
                  Below the factory minimum.{" "}
                  <Link href={`/pools?product=${productId}`}>Explore group orders →</Link>
                </p>
              )}
              <p>
                {total
                  ? "Estimated product price only. Request a quote to confirm costs."
                  : "Request a quote to confirm the price for this quantity."}
              </p>
            </>
          )}
        </div>
        <div className={styles.actions}>
          <div className={styles.quoteBar}>
            <a href="#qty" className={`inline-flex ${styles.edit}`} aria-label="Edit quantity">
              <span>{qty ? `${formatQuantity(qty)} · Estimate` : "Quantity"}</span>
              <strong>{total ?? (qty ? "On request" : "Enter quantity")}</strong>
            </a>
            {qty ? (
              <Link
                className={`inline-flex ${styles.quote}`}
                href={`/rfq?product=${encodeURIComponent(productId)}&qty=${qty}`}
              >
                Request a quote <span aria-hidden="true">→</span>
              </Link>
            ) : (
              <button type="button" className={styles.quote} disabled>
                Request a quote
              </button>
            )}
          </div>
          <Link href={sampleHref}>Request a sample</Link>
          {!guest && (
            <button type="submit" disabled={pending || !qty}>
              {pending ? "Adding…" : "Add to quote list"}
            </button>
          )}
        </div>
        {state && (
          <p role="status" className={`mt-2 text-sm ${state.ok ? "text-[#166534]" : "text-[#854D0E]"}`}>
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
