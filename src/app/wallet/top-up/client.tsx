"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { requestTopup, type TopupState } from "./actions";

function usd(c: number) {
  return `US$ ${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function TopupForm({
  initialAmount,
  reference,
  availableMinor,
  live,
}: {
  initialAmount: string;
  reference: string;
  availableMinor: number | null;
  live: boolean;
}) {
  const [state, action, pending] = useActionState<TopupState, FormData>(requestTopup, null);
  const [raw, setRaw] = useState(initialAmount);
  const amountMinor = Math.round((Number.parseFloat(raw.replace(/[^\d.]/g, "")) || 0) * 100);

  if (state?.ok) {
    return (
      <section className="rounded-card border border-line bg-white p-4">
        <h2 className="text-[14px] font-[650] text-heading">Top-up request recorded</h2>
        <p className="mt-1 text-[13px] text-[#374151]">{state.message}</p>
        <p className="mt-2 text-[13px] text-[#374151]">
          Put this reference on your transfer: <strong className="font-mono">{state.reference}</strong>
        </p>
        <div className="mt-3">
          <Link href="/wallet" className="text-[13px] font-semibold text-primary">
            Back to wallet
          </Link>
        </div>
      </section>
    );
  }

  return (
    <form action={action} className="grid grid-cols-[minmax(0,1fr)_320px] gap-4">
      <div className="flex max-w-[760px] min-w-0 flex-col gap-4">
        <section className="rounded-card border border-line bg-white p-4">
          <h2 className="mb-3 text-[14px] font-[650] text-heading">How much</h2>
          <label htmlFor="amt" className="block text-[12px] font-semibold text-heading">
            Amount (US$)
          </label>
          <input
            id="amt"
            name="amount"
            inputMode="decimal"
            required
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            placeholder="0.00"
            className="mt-1 h-9 w-48 rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px] tabular-nums"
          />
          <p className="mt-1 text-[11px] text-[#6B7280]">The wallet is held in US dollars.</p>
        </section>

        <section className="rounded-card border border-line bg-white p-4">
          <h2 className="mb-3 text-[14px] font-[650] text-heading">How you pay</h2>
          <div className="space-y-2 text-[13px]">
            <label className="flex items-start gap-2 rounded-control border border-primary bg-[#EFF5FF] p-3">
              <input type="radio" name="method" value="bank_transfer" defaultChecked className="mt-1" />
              <span>
                <span className="font-semibold text-heading">Bank transfer, USD</span>
                <span className="block text-[12px] text-[#6B7280]">
                  No fee from us. Credited once finance confirms the money has arrived.
                </span>
              </span>
            </label>
            {/* STUB: card needs the payment-provider checkout (create_payment_checkout),
                and local-currency transfer has no top-up path. See GAPS.md. */}
            <label className="flex items-start gap-2 rounded-control border border-line p-3 opacity-60">
              <input type="radio" name="method" value="card" disabled className="mt-1" />
              <span>
                <span className="font-semibold text-heading">Card</span>
                <span className="block text-[12px] text-[#6B7280]">Not available yet.</span>
              </span>
            </label>
            <label className="flex items-start gap-2 rounded-control border border-line p-3 opacity-60">
              <input type="radio" name="method" value="local" disabled className="mt-1" />
              <span>
                <span className="font-semibold text-heading">Local transfer</span>
                <span className="block text-[12px] text-[#6B7280]">Not available yet.</span>
              </span>
            </label>
          </div>
          <div className="mt-3">
            <label htmlFor="ref" className="block text-[12px] font-semibold text-heading">
              Payment reference
            </label>
            <input
              id="ref"
              name="reference"
              defaultValue={reference}
              className="mt-1 h-9 w-56 rounded-control border border-[#CBD2DC] bg-white px-2.5 font-mono text-[13px]"
            />
            <p className="mt-1 text-[11px] text-[#6B7280]">Put this on your transfer so finance can match it.</p>
          </div>
        </section>

        <section className="rounded-card border border-line bg-white p-4">
          <h2 className="mb-2 text-[14px] font-[650] text-heading">What the wallet is</h2>
          <p className="text-[13px] leading-5 text-[#374151]">
            Prepaid credit you recharge and spend on orders, samples, pool commitments and warehouse charges. It is not
            an escrow account and no third party holds it. A balance you have not spent can be refunded to the account
            it came from; it is never paid out as cash.
          </p>
        </section>
      </div>

      <div className="flex flex-col gap-4">
        <section className="rounded-card border border-line bg-white p-4">
          <h2 className="mb-2 text-[14px] font-[650] text-heading">Summary</h2>
          <div className="space-y-1.5 text-[13px]">
            <div className="flex justify-between">
              <span className="text-[#6B7280]">Top up</span>
              <span className="font-semibold text-heading tabular-nums">{amountMinor > 0 ? usd(amountMinor) : "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#6B7280]">Fee</span>
              <span className="text-heading">none from us</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#6B7280]">Available after credit</span>
              <span className="font-semibold text-heading tabular-nums">
                {availableMinor != null && amountMinor > 0 ? usd(availableMinor + amountMinor) : "—"}
              </span>
            </div>
          </div>
          <button
            type="submit"
            disabled={pending || !live}
            title={live ? undefined : "Online top-up requests are not switched on yet"}
            className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-button bg-primary px-[13px] text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
          >
            {pending ? "Recording…" : "Request top-up"}
          </button>
          <p className="mt-2 text-[12px] text-[#6B7280]">
            {live
              ? "Nothing is charged here. You send the transfer from your bank; we credit the wallet when it lands."
              : "Online top-up requests are not switched on yet. Contact Support to top up."}
          </p>
          {state && !state.ok && (
            <p role="status" className="mt-2 text-[12px] text-[#854D0E]">
              {state.message}
            </p>
          )}
        </section>
      </div>
    </form>
  );
}
