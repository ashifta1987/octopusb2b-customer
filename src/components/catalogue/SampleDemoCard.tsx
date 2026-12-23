"use client";

import { useEffect, useRef, useState } from "react";

type Basket = {quoteId:string;variant:string;country:string;qty:number;service:string;postcode:string;total:number;attempt:string};
type Session = { amount:number; confirmed:boolean; retry:boolean; cancelled:boolean; ref:string; intent_id: string; client_secret: string; proof: string };
type Phase = "loading" | "ready" | "paying" | "verify" | "pending" | "done" | "failed" | "cancelled" | "unverified";

async function request(action: "start" | "verify" | "resume", body:object) {
  const res = await fetch("/api/sample-demo/" + action, {
    method: "POST", cache: "no-store", redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    const info = await res.json().catch(() => ({}));
    throw new Error(info.code || "session-"+res.status);
  }
  return res.json();
}

export function SampleDemoCard({basket, storageKey, onBusy, onVerified}:{onVerified:(ref:string)=>void;basket:Basket;storageKey:string;onBusy:(v:boolean)=>void}) {
  const amount = "US$ " + (basket.total/100).toFixed(2);
  const [receipt,setReceipt]=useState("");
  const [phase,setPhase] = useState<Phase>("loading");
  const [message,setMessage] = useState("");
  const [attempt,setAttempt] = useState(0);
  const confirm = useRef<null | ((s: Session) => Promise<unknown>)>(null);
  const [currentKey,setCurrentKey]=useState(basket.attempt);
  const current = JSON.stringify({...basket,attempt:currentKey});
  const submitted = useRef(false);
  const locked = useRef(false);
  const busy = phase === "paying" || phase === "verify";

  useEffect(() => {
    if (phase === "done" && receipt) onVerified(receipt);
  }, [phase, receipt, onVerified]);

  useEffect(() => {
    let disposed = false;
    let timeout: number | undefined;
    const reset = () => {
      window.clearTimeout(timeout);
      confirm.current = null;
    };
    let cleanup = () => {};
    async function mount() {
      let resume=submitted.current;
      try { resume ||= sessionStorage.getItem(storageKey)===currentKey; } catch {}
      if (resume) {
        try {
          const r=await request("resume",JSON.parse(current));
          if (disposed) return;
          if (r.confirmed === true && r.ref && r.amount === basket.total) { setReceipt(r.ref); setPhase("done"); return; }
          if (r.confirmed) throw Error("Mismatch");
          if (r.cancelled) { setPhase("cancelled"); return; }
          if (r.found && !r.retry) { setPhase("pending"); return; }
        } catch {
          if (!disposed) setPhase("unverified");
          return;
        }
      }
      // Loading the SDK does not guarantee that its cross-origin fields mounted.
      timeout=window.setTimeout(()=>{
        if (disposed) return;
        disposed=true;
        reset();
        cleanup();
        cleanup=()=>{};
        setPhase("failed");
      },18000);
      const { init, createElement } = await import("@airwallex/components-sdk");
      if (disposed) return;
      await init({ env:"sandbox", enabledElements:["payments"] });
      if (disposed) return;
      const card = await createElement("card", { autoCapture:true });
      if (!card) throw Error("Card unavailable");
      cleanup = () => { card.destroy(); };
      if (disposed) return cleanup();
      card.mount("octo-sample-card");
      // The SDK attaches the event target during mount. A change notification
      // also establishes readiness if the initial ready notification raced us.
      const ready=()=>{
        if (disposed || confirm.current) return;
        window.clearTimeout(timeout);
        confirm.current = async ({intent_id,client_secret}) => card.confirm({intent_id,client_secret});
        setPhase("ready");
      };
      card.on("ready",ready);
      // Card validation belongs to the SDK during confirm. Some SDK versions
      // do not publish a completion flag for every valid test card.
      card.on("change",ready);
    }
    mount().catch(() => { if (!disposed) { reset(); setPhase("failed"); } });
    return () => { disposed = true; window.clearTimeout(timeout); confirm.current = null; cleanup(); };
  },[attempt,current,currentKey,storageKey,basket.total]);

  async function pay() {
    if (locked.current || !confirm.current || phase!=="ready") return;
    locked.current = true; onBusy(true);
    setMessage("");
    try {
      setPhase("paying");
      submitted.current=true;
      try { sessionStorage.setItem(storageKey,currentKey); } catch {}
      const s: Session = await request("start",{...JSON.parse(current),deliveryConfirmed:true});
      if (!s.ref || s.amount !== basket.total) throw Error("Mismatch");
      if (s.confirmed === true) { setReceipt(s.ref); setPhase("done"); return; }
      if (s.cancelled) { setPhase("cancelled"); return; }
      if (!s.retry) { setPhase("pending"); return; }
      try { await confirm.current(s); } catch { /* A browser error is not a payment outcome. */ }
      setPhase("verify");
      const result = await request("verify",{proof:s.proof,total:basket.total});
      if(result.amount!==basket.total || result.ref!==s.ref) throw Error("Mismatch");
      if (result.confirmed === true) { setReceipt(result.ref); setPhase("done"); }
      else if (result.cancelled) setPhase("cancelled");
      else if (result.retry) {
        setMessage("Payment incomplete. Check your sandbox card details and try again.");
        setPhase("ready");
      } else setPhase("pending");
    } catch {
      setPhase("unverified");
    } finally { locked.current = false; onBusy(false); }
  }

  const label = { loading:"Loading card fields…", ready:"Test "+amount+" in sandbox", paying:"Processing test…", verify:"Checking payment…", pending:"Check test status", failed:"Reload card fields", cancelled:"Start a new test", unverified:"Check test status", done:"Payment verified" }[phase];
  return (
    <section aria-label="Sandbox card payment" className="mt-3 min-w-0 break-words rounded-xl border border-line bg-white p-3 text-navy">
      <div className="flex items-center justify-between gap-2">
        <strong className="text-sm">Airwallex test card</strong>
        <span className="rounded bg-[#E7F0FF] px-2 py-1 text-[10px] font-bold tracking-wider">SANDBOX</span>
      </div>
      <div hidden={["done","failed","cancelled","unverified","pending"].includes(phase)}>
        <p className="mt-2 text-xs text-[#425573]">Card number, expiry and security code</p>
        <div className="mt-1 rounded-lg border border-[#9BB5D4] bg-white px-2 py-3 focus-within:ring-2 focus-within:ring-blue-500">
          <div id="octo-sample-card" className="min-h-7 w-full min-w-0" />
        </div>
      </div>
      <div role="status" className="text-xs">
        {message && <p className="mt-2 text-red-700">{message}</p>}
        {phase === "failed" && <p className="mt-2">Secure fields could not load. No payment was submitted.</p>}
        {phase === "cancelled" && <p className="mt-2">Airwallex closed this test. You can start a new one.</p>}
        {phase === "unverified" && <p className="mt-2">We could not verify this test. Check the price and your sign-in, then check the status again.</p>}
        {phase === "pending" && <p className="mt-2">Waiting for Airwallex confirmation. Check again without resubmitting.</p>}
        {phase === "done" && <p className="mt-3 rounded-lg break-all bg-emerald-50 p-3 font-semibold text-emerald-800">{amount} sandbox payment verified. Test receipt {receipt}</p>}
      </div>
      {phase !== "done" && <button type="button" disabled={busy || phase==="loading"} onClick={() => {
        if (phase!=="ready") {
          if (phase==="cancelled") { submitted.current=false; setCurrentKey(crypto.randomUUID()); try { sessionStorage.removeItem(storageKey); } catch {} }
          setMessage(""); setPhase("loading"); setAttempt(a => a+1);
        }
        else void pay();
      }} className="mt-3 w-full rounded-lg bg-navy px-2 py-3 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60">{label}</button>}
      <p className="mt-2 text-[11px] leading-4 text-[#425573]">Airwallex test cards only. This test uses your quoted total. It creates no live order, wallet entry or shipment.</p>
    </section>
  );
}

