"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { goToHostedPayment, type OnlineCheckout } from "@/lib/pay-online";

function usd(c: number) {
  return `US$ ${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Paid → confirmation. Unpaid → "confirming" for up to ~90 s (the provider's
 * webhook usually lands within seconds), then a Pay button that reopens the
 * same checkout. Cancelled → say so.
 */
export function SampleDone({ id, orderNumber, paymentState, totalCents, cancelled, country, onlinePayments }: {
  onlinePayments: boolean;
  id: string; orderNumber: string; paymentState: string; totalCents: number; cancelled: boolean; country: string | null;
}) {
  const [voided,setVoided] = useState(cancelled);
  const [state, setState] = useState(paymentState);
  const [waited, setWaited] = useState(0);
  const [paying, setPaying] = useState(false);
  const [err, setErr] = useState("");
  const timer = useRef<number | null>(null);
  const paid = state === "paid";
  const settling = onlinePayments && !paid && !voided && waited < 90;

  useEffect(() => {
    if (paid || voided || !onlinePayments) return;
    let stop = false;
    const tick = async () => {
      try {
        const r = await fetch(`/api/dropship-sample/status?order=${id}`, { cache: "no-store" });
        const j = (await r.json().catch(() => ({}))) as { ok?: boolean; cancelled?: boolean; paymentState?: string };
        if (!stop && j.ok && j.cancelled) setVoided(true);
        if (!stop && j.ok && j.paymentState) setState(j.paymentState);
      } catch { /* keep waiting */ }
      if (!stop) setWaited((w) => w + 3);
    };
    timer.current = window.setInterval(tick, 3000);
    return () => { stop = true; if (timer.current) window.clearInterval(timer.current); };
  }, [id, paid, voided, onlinePayments]);

  useEffect(() => { if ((paid || waited >= 90) && timer.current) window.clearInterval(timer.current); }, [paid, waited]);

  const lock = useRef(false);
  const payNow = async () => {
    if (lock.current || paid || voided || !onlinePayments) return;
    lock.current=true;
    setPaying(true); setErr("");
    try {
      const r = await fetch("/api/dropship-sample/pay", { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(25000), body: JSON.stringify({ order: id }) });
      const j = (await r.json().catch(() => ({}))) as OnlineCheckout;
      if (!j.ok) {
        if (j.code === "paid") { setState("paid"); return; }
        setErr(j.message || "Check the order status before retrying."); return;
      }
      const here = new URL(window.location.href);
      await goToHostedPayment(j, { successUrl: here.toString(), cancelUrl: here.toString(), country: country ?? undefined });
    } catch { setErr("The payment page could not be opened. Check your order before retrying."); }
    finally { lock.current=false; setPaying(false); }
  };

  if (paid) {
    return (
      <section className="rounded-card border border-[#A7F3D0] bg-[#ECFDF5] p-5">
        <h2 className="text-[18px] font-bold text-heading">Payment received · {orderNumber}</h2>
        <p className="mt-1 text-[13px] text-heading">{usd(totalCents)} paid. We pick, pack and ship from Foshan; tracking appears in your orders once it leaves.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/orders" className="inline-flex h-10 items-center rounded-button bg-primary px-4 text-[13px] font-semibold text-white hover:bg-primary-hover">View orders</Link>
          <Link href="/dropship-catalogue" className="inline-flex h-10 items-center rounded-button border border-[#CBD2DC] bg-white px-4 text-[13px] font-semibold text-heading">Back to catalogue</Link>
        </div>
      </section>
    );
  }
  if (voided) {
    return (
      <section className="rounded-card border border-line bg-white p-5">
        <h2 className="text-[18px] font-bold text-heading">Order cancelled · {orderNumber}</h2>
        <p className="mt-1 text-[13px] text-[#6B7280]">This sample order was cancelled before payment. Nothing was charged.</p>
        <Link href="/dropship-catalogue" className="mt-3 inline-flex h-10 items-center rounded-button bg-primary px-4 text-[13px] font-semibold text-white hover:bg-primary-hover">Back to catalogue</Link>
      </section>
    );
  }
  return (
    <section className="rounded-card border border-[#BFD3EE] bg-[#EEF4FC] p-5" aria-live="polite">
      <h2 className="text-[18px] font-bold text-heading">{settling ? "Confirming your payment…" : "Awaiting payment"} · {orderNumber}</h2>
      <p className="mt-1 text-[13px] text-heading">
        {!onlinePayments
          ? "Online payment is currently unavailable. Check the payment status in Orders before trying again."
          : settling
          ? `We are waiting for the payment provider to confirm ${usd(totalCents)}. This usually takes a few seconds; you can leave this page — the order updates on its own.`
          : `${usd(totalCents)} is still outstanding for this sample. Pay now to start the order, or it stays in your orders as awaiting payment.`}
      </p>
      {settling && <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white"><div className="h-full animate-pulse rounded-full bg-primary" style={{ width: `${Math.min(95, 10 + waited)}%` }} /></div>}
      {err && <p role="alert" className="mt-2 text-[12px] text-[#B91C1C]">{err}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {onlinePayments && !settling && (
          <button type="button" onClick={payNow} disabled={paying} className="inline-flex h-10 items-center rounded-button bg-primary px-4 text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-50">
            {paying ? "Opening payment page…" : `Pay ${usd(totalCents)} now`}
          </button>
        )}
        <Link href="/orders" className="inline-flex h-10 items-center rounded-button border border-[#CBD2DC] bg-white px-4 text-[13px] font-semibold text-heading">View orders</Link>
      </div>
    </section>
  );
}

