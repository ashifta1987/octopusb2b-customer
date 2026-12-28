"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { MIN_MARGIN_BP, type Draft } from "@/lib/store-builder";
import { money } from "@/lib/hosted-store";
import { domainName } from "@/lib/store-domains";
import { inspectInventory } from "@/app/dropship/store-builder/inventory-actions";
import { checkLifetime, priceFix, verified, type InventoryReport } from "@/lib/store-readiness";
import { rehearse, scenarios, type Scenario } from "@/lib/store-rehearsal";
import css from "./Readiness.module.css";

type Props = {
  draft: Draft;
  set: (patch: Partial<Draft>) => void;
  report?: InventoryReport;
  change: (report?: InventoryReport) => void;
  disabled: boolean;
};

export function Readiness({draft, set, report, change, disabled}: Props) {
  const [message, note] = useState("");
  const [checking, lock] = useState(false);
  const ticket = useRef(0);
  const [item, select] = useState(0);
  const [scenario, choose] = useState<Scenario>("Successful delivery");
  const [ran, run] = useState(false);
  useLayoutEffect(() => () => {ticket.current++}, []);
  useLayoutEffect(() => {
    if (!report) return;
    const timer = setTimeout(() => {
      change();
      note("Check expired. Refresh stock and delivery before continuing.");
    }, Math.max(0, report.checkedAt + checkLifetime - Date.now()));
    return () => clearTimeout(timer);
  }, [report, change]);

  async function check(repair: boolean) {
    if (checking || disabled || (repair && !report)) return;
    const request = ++ticket.current;
    note("");
    lock(true);
    change();
    run(false);
    select(0);
    try {
      const result = await inspectInventory(draft);
      if (request !== ticket.current) return;
      if ("error" in result) { note(result.error); return; }
      if (repair && report) {
        const prices = priceFix(draft,report,result.report);
        if (prices) { set({prices}); return; }
        note("The figures changed. Review the latest check before updating prices.");
      }
      change(result.report);
    } catch {
      if (request === ticket.current) note("Check unavailable. No prices were changed.");
    } finally {
      if (request === ticket.current) lock(false);
    }
  }

  const valid = verified(report,draft);
  const fixable = report && priceFix(draft, report, report);
  const line = report?.lines[item];
  const result = ran && line && valid ? rehearse(line, scenario) : null;
  return <section className={css.panel} aria-label="Stock and pricing">
    <div className={css.top}>
      <h3>Stock and pricing</h3>
      <button type="button" disabled={disabled||checking} onClick={()=>void check(false)}>
        {checking ? "Checking…" : report ? "Refresh check" : "Check stock and prices"}
      </button>
    </div>
    <p>Recheck the saved selection in My Products, warehouse availability and delivery to {draft.country}. Selling prices include delivery.</p>
    {message && <p role="alert" className={css.warn}>{message}</p>}
    {report && <>
      <p>Destination {report.country} {report.postcode} · Valid until {new Date(report.checkedAt + checkLifetime).toLocaleTimeString()} · Checkout off</p>
      <p role="status" className={valid ? css.pass : css.warn}>
        {report.lines.filter(x=>!x.issue).length} of {report.lines.length} passed · Draft {report.revision} · {new Date(report.checkedAt).toLocaleTimeString()}
      </p>
      <ul className={css.lines}>{report.lines.map(x=><li key={x.id}>
        <strong>{x.title}</strong>
        <span>{x.retail ? money(x.retail) : "Price missing"} retail
          {x.cost !== null && " · "+money(x.cost)+" delivered cost"}
          {x.margin !== null && " · "+(x.margin/100).toFixed(2)+"% margin"}</span>
        {x.terms && x.delivery !== null && <span>
          {x.terms.serviceName} · {money(x.delivery)} delivery
          {x.terms.daysMin !== null && x.terms.daysMax !== null
            ? " · " + x.terms.daysMin + "–" + x.terms.daysMax + " days" : " · Delivery time unconfirmed"}
          {" · " + (x.terms.dutyTerms ?? "Duty terms unconfirmed")}
        </span>}
        {x.shippingLimit != null && <span>
          {x.shippingLimit > 0
            ? "Delivery limit for a " + MIN_MARGIN_BP / 100 + "% margin · " + money(x.shippingLimit)
            : "This price leaves no room for delivery at the minimum margin."}
          {x.shippingLimit > 0 && x.delivery !== null && x.delivery > x.shippingLimit &&
            " · " + money(x.delivery - x.shippingLimit) + " over limit"}
        </span>}
        {x.issue && <span className={css.warn}>{x.issue}{x.minimum && " · Minimum "+money(x.minimum)}</span>}
      </li>)}</ul>
      {fixable && <button type="button" disabled={disabled||checking} onClick={()=>void check(true)}>Recheck and save minimum prices to draft</button>}
      {!valid && !fixable && <p>{report.lines.some(x=>x.issue === "Delivery quote unavailable")
        ? "Check the delivery destination and retry. A delivery limit is an estimate of what you can spend. It cannot replace a carrier quote."
        : "Review held items in My Products, then reload your saved draft to refresh the selection."}</p>}
      {valid && <details className={css.trial}>
        <summary>Rehearse an order</summary>
        <p>Local simulation only. No payment, order, stock change or shipment will be made.</p>
        <label>Product<select value={item} onChange={e=>{select(Number(e.target.value));run(false)}}>
          {report.lines.map((x,i)=><option key={x.id} value={i}>{x.title}</option>)}
        </select></label>
        <label>Test scenario<select value={scenario} onChange={e=>{choose(e.target.value as Scenario);run(false)}}>
          {Object.keys(scenarios).map(s=><option key={s}>{s}</option>)}
        </select></label>
        <button type="button" onClick={()=>run(true)}>Run simulation</button>
        {result && <div className={css.receipt} role="status">
          <strong>Simulated · {money(result.total)} USD · {result.stage}</strong>
          <ol>{result.history.map(text=><li key={text}>{text}</li>)}</ol>
        </div>}
      </details>}
    </>}
  </section>;
}

export function DomainSetup({handle}: {handle: string | null}) {
  const [value, type] = useState("");
  const name = domainName(value);
  return <details className={css.panel}>
    <summary>Plan a custom domain</summary>
    <p>{handle ? "Your hosted catalogue is available at /s/"+handle : "Your catalogue has no confirmed public address yet."}</p>
    <label>Store domain<input value={value} autoCapitalize="none" autoComplete="off" spellCheck={false}
      onChange={e=>type(e.target.value)} maxLength={254} placeholder="shop.yourbrand.com" /></label>
    {value && (name ? <div role="status" className={css.receipt}>
      <strong>{name} · Format valid</strong>
      <ol>
        <li>Review your catalogue and obtain approval for hosting.</li>
        <li>Verify ownership with the DNS record supplied by the hosting provider.</li>
        <li>After approval, bind the domain to this catalogue and verify HTTPS and product links.</li>
      </ol>
    </div> : <p className={css.warn} role="alert">Enter a public domain without a protocol, path, port or wildcard.</p>)}
    <p>Format check only. This field is temporary. It does not register, verify or connect a domain.</p>
  </details>;
}
