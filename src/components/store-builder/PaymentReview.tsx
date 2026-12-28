"use client";

import { useEffect, useRef, useState } from "react";
import { checkPaymentAccount } from "@/app/dropship/store-builder/payment-review-actions";
import type { Draft } from "@/lib/store-builder";
import { checkLifetime, type InventoryReport } from "@/lib/store-readiness";
import { paymentPlan, reviewNotes, routes, type AccountResult, type ReviewPath } from "@/lib/store-payment-review";
import css from "./PaymentReview.module.css";

const errors = {
  session: "Sign in with a single merchant account and reopen this store.",
  owner: "Only the company and dropshipping owner can check payment setup.",
  unavailable: "We couldn’t verify your account. Try again or review your dropshipping access.",
  draft: "Wait for the draft to finish saving, then check again.",
};

type Props = { scope: string; draft: Draft; report?: InventoryReport; disabled: boolean };

export function PaymentReview({scope,draft,report,disabled}: Props) {
  const [path,choose] = useState<ReviewPath>("existing");
  const [result,show] = useState<AccountResult>();
  const [busy,lock] = useState(false);
  const [expired,expire] = useState(false);
  const request = useRef(0);
  const account = result && "review" in result ? result.review : undefined;
  const plan = account && paymentPlan(account,draft,report,path);
  useEffect(()=>()=>{
    request.current++;
  },[]);
  useEffect(()=>{
    if (!account) return;
    const clear = () => { show(undefined); expire(true); };
    const timer = setTimeout(clear,Math.max(0,account.checkedAt+checkLifetime-Date.now()));
    const hidden = () => { if (document.hidden) clear(); };
    document.addEventListener("visibilitychange",hidden);
    return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",hidden);};
  },[account]);
  async function check() {
    if (disabled || busy) return;
    const ticket = ++request.current;
    lock(true);show(undefined);expire(false);
    try {
      const answer = await checkPaymentAccount(scope,draft);
      if (ticket === request.current) {
        if (document.hidden) expire(true);
        else show(answer);
      }
    } catch {
      if (ticket === request.current) show({error:"unavailable"});
    } finally {
      if (ticket === request.current) lock(false);
    }
  }
  return <details className={css.panel} onToggle={e=>{
    if (!e.currentTarget.open) {request.current++;show(undefined);lock(false);expire(false);}
  }}>
    <summary><span>Merchant payments</span><span className={css.off}>Checkout off</span></summary>
    <p>Check your saved store and see what Airwallex still needs. This review cannot connect an account, take a payment or publish your store.</p>
    <label>Airwallex setup
      <select value={path} onChange={e=>choose(e.target.value as ReviewPath)}>
        <option value="existing">{routes.existing.label}</option>
        <option value="new">{routes.new.label}</option>
      </select>
    </label>
    {!plan && <p>{routes[path].instruction}</p>}
    <button type="button" disabled={busy || disabled} onClick={()=>void check()}>
      {busy ? "Checking account…" : account ? "Recheck account" : "Check my account"}
    </button>
    <div role="status">
      {expired && <p>Check your account again for the latest status.</p>}
      {result && "error" in result && <p>{errors[result.error]}</p>}
      {plan && account && <p><strong>{plan.passed} of {plan.checks.length} Octopus checks passed</strong>
        {" · Draft " + account.revision + " · " + new Date(account.checkedAt).toLocaleTimeString()}</p>}
    </div>
    {plan && account && <>
      <div className={css.grid}>
        <section>
          <h4>Octopus account and store</h4>
          <ul>{plan.checks.map(c=><li key={c.label}>
            <span>{c.label}</span><strong data-ok={c.pass}>{c.pass ? "Passed" : "Review"}</strong>
          </li>)}</ul>
          {!account.companyVerified && <a href="/verification">Review verification</a>}
        </section>
        <section>
          <h4>Still required before checkout</h4>
          <ol>{plan.pending.map(item=><li key={item}>{item}</li>)}</ol>
        </section>
      </div>
      {plan.passed < plan.checks.length && <p>{routes[path].instruction}</p>}
      <p className={css.next}><strong>Next step</strong> {plan.next}</p>
      <details>
        <summary>Review notes for your team</summary>
        <p>Copy these notes if needed. Nothing is sent automatically.</p>
        <textarea aria-label="Payment review notes" readOnly rows={9} value={reviewNotes(account,plan,path)}
          onFocus={event=>event.currentTarget.select()} />
      </details>
    </>}
    <p className={css.note}>Airwallex access is unverified. Never enter passwords, API keys or bank details here.</p>
  </details>;
}
