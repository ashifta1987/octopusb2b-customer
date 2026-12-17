"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Plan = { code: string; title: string; minor: number; period: string; test: boolean };
type Subscription = Plan & { id: string; status: string; ends: string; renew: boolean };
type Options = { wallet: number; plans: Plan[]; subscriptions: Subscription[] };

const amount = (n: number) => "USD " + (n / 100).toFixed(2);
const action = "rounded-lg bg-navy px-4 py-3 text-sm font-semibold text-white disabled:opacity-60";
const endpoint = "https://octopusb2b-payments-git-feature-airwallex-demo-hk-sanford1.vercel.app/api/airwallex/test-personal";

export default function SandboxPayments() {
  const [data, setData] = useState<Options | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState("");
  async function load() {
    try {
      const { data, error } = await createClient().rpc("aw_customer_options" as never);
      if (error || !data) throw Error();
      setData(data as unknown as Options);
    } catch {
      setData(null);
      setNote("A verified staging company and wallet permissions are required.");
    }
  }
  useEffect(() => {
    void load();
    window.addEventListener("pageshow", load);
    return () => window.removeEventListener("pageshow", load);
  }, []);
  async function pay(plan: string | null) {
    if (busy) return;
    setBusy(true);
    setNote("");
    try {
      const {data:ticket,error} = await createClient().rpc("aw_personal_checkout" as never, {p_plan:plan} as never);
      if (error || typeof ticket !== "string") throw Error();
      const form = document.createElement("form");
      form.method = "post";
      form.action = endpoint;
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = "ticket";
      input.value = String(ticket);
      form.appendChild(input);
      document.body.appendChild(form);
      form.submit();
      form.remove();
    } catch {
      setNote("Checkout unavailable. Check your permissions or existing subscription.");
    } finally { setBusy(false); }
  }
  async function renewal(s: Subscription) {
    setBusy(true);
    try {
      const {error} = await createClient().rpc("aw_change_renewal" as never, {p_id:s.id,p_enabled:!s.renew,p_minor:s.minor} as never);
      if (error) throw Error();
      setConfirm("");
      setNote(s.renew ? "Renewal cancelled. Access continues until the end of the paid period." : "Wallet renewal enabled.");
      await load();
    } catch { setNote("No change confirmed. Refresh to check the plan and your permissions."); }
    finally { setBusy(false); }
  }
  return <section className="mb-5 rounded-card border border-line bg-white p-5 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-bold text-heading">Airwallex · Customer sandbox</h2>
      <button type="button" className="font-semibold underline" disabled={busy} onClick={()=>{setNote(""); void load();}}>Refresh</button>
    </div>
    <p className="my-2">Use test cards only. Payments affect your staging company. No real money moves.</p>
    <p role="status">{note || (!data ? "Checking wallet access…" : "")}</p>
    {data && <>
      <div className="my-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <strong>Test wallet balance · {amount(data.wallet)}</strong>
        <button type="button" className={action} disabled={busy} onClick={()=>pay(null)}>Add USD 1.00</button>
      </div>
      <h3 className="font-bold text-heading">Subscriptions</h3>
      {!data.plans.length && !data.subscriptions.length && <p>No eligible plans are available for this company.</p>}
      {data.plans.map(p=><div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3" key={p.code}>
        <div><strong>{p.title}</strong><p>{p.period} · Renewal is off by default.</p></div>
        <button type="button" className={action} disabled={busy} onClick={()=>pay(p.code)}>Pay {amount(p.minor)}</button>
      </div>)}
      {data.subscriptions.map(s=><div className="mt-3 space-y-2 border-t border-line pt-3" key={s.id}>
        <strong>{s.title} · {s.status.replace("_"," ")}</strong>
        <p>{s.renew?"Renews":"Ends"} {new Date(s.ends).toLocaleDateString()} · {amount(s.minor)} · {s.period}</p>
        {s.renew ? <button type="button" disabled={busy} className="underline" onClick={()=>renewal(s)}>Cancel renewal</button> :
          s.status==="active" && <><label className="block"><input type="checkbox" checked={confirm===s.id} onChange={e=>setConfirm(e.target.checked?s.id:"")} /> I agree to pay {amount(s.minor)} from the staging wallet each {s.period==="annual"?"year":"month"} until cancelled. Failed renewals retry for up to seven days.</label>
          <button type="button" disabled={busy||confirm!==s.id} className={action} onClick={()=>renewal(s)}>Enable wallet renewal</button></>}
      </div>)}
    </>}
  </section>;
}
