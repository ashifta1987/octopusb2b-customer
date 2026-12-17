"use client";

import { useEffect, useRef, useState } from "react";

type Session = { intent_id: string; client_secret: string; proof: string };
type Phase = "loading" | "ready" | "paying" | "verify" | "pending" | "done" | "failed";

async function request(action: "start" | "verify", proof?: string) {
  const res = await fetch("/api/sample-demo/" + action, {
    method: "POST", cache: "no-store", redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ proof }), signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    const info = await res.json().catch(() => ({}));
    throw new Error(info.code || "session-"+res.status);
  }
  return res.json();
}

export function SampleDemoCard() {
  const [phase,setPhase] = useState<Phase>("loading");
  const [message,setMessage] = useState("");
  const [attempt,setAttempt] = useState(0);
  const confirm = useRef<null | ((s: Session) => Promise<unknown>)>(null);
  const session = useRef<Session | null>(null);
  const locked = useRef(false);
  const busy = phase === "paying" || phase === "verify";

  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    async function mount() {
      const { init, createElement } = await import("@airwallex/components-sdk");
      if (disposed) return;
      await init({ env:"sandbox", enabledElements:["payments"] });
      if (disposed) return;
      const card = await createElement("card", { autoCapture:true });
      if (!card) throw Error("Card unavailable");
      cleanup = () => { card.destroy(); };
      if (disposed) return cleanup();
      card.mount("octo-sample-card");
      confirm.current = async ({intent_id,client_secret}) => card.confirm({intent_id,client_secret});
      setPhase("ready");
    }
    mount().catch(() => { if (!disposed) setPhase("failed"); });
    return () => { disposed = true; confirm.current = null; cleanup(); };
  },[attempt]);

  async function pay() {
    if (locked.current || !confirm.current) return;
    locked.current = true;
    setMessage("");
    try {
      if (phase !== "pending") {
        setPhase("paying");
        const s: Session = session.current ?? await request("start");
        session.current = s;
        try { await confirm.current(s); } catch { /* verify even after an interrupted confirmation */ }
      }
      setPhase("verify");
      const result = await request("verify",session.current?.proof);
      if (result.confirmed) setPhase("done");
      else if (result.retry) {
        setMessage("Payment incomplete. Check your sandbox card details and try again.");
        setPhase("ready");
      } else setPhase("pending");
    } catch (error) {
      if (session.current) setPhase("pending");
      else {
        setMessage("Could not start the test. Please retry. (" + (error instanceof Error && /^(gateway-\w+|session-\d+|network)$/.test(error.message) ? error.message : "connection") + ")");
        setPhase("ready");
      }
    } finally { locked.current = false; }
  }

  const label = { loading:"Loading card fields…", ready:"Test US$5.53 in sandbox", paying:"Processing test…", verify:"Checking payment…", pending:"Check test status", failed:"Reload card fields", done:"Payment verified" }[phase];
  return (
    <section aria-label="Sandbox card payment" className="mt-3 rounded-xl border border-[#BFD3EE] bg-white p-3 text-[#102F50]">
      <div className="flex items-center justify-between gap-2">
        <strong className="text-sm">Test card</strong>
        <span className="rounded bg-[#E7F0FF] px-2 py-1 text-[10px] font-bold tracking-wider">SANDBOX</span>
      </div>
      <div hidden={phase === "done" || phase === "failed"}>
        <p className="mt-2 text-xs text-[#425573]">Card number, expiry and security code</p>
        <div className="mt-1 rounded-lg border border-[#9BB5D4] bg-white px-2 py-3 focus-within:ring-2 focus-within:ring-blue-500">
          <div id="octo-sample-card" className="min-h-6 w-full" />
        </div>
      </div>
      <div role="status" className="text-xs">
        {message && <p className="mt-2 text-red-700">{message}</p>}
        {phase === "failed" && <p className="mt-2">Secure fields could not load.</p>}
        {phase === "pending" && <p className="mt-2">Waiting for Airwallex confirmation. Check again without resubmitting.</p>}
        {phase === "done" && <p className="mt-3 rounded-lg bg-emerald-50 p-3 font-semibold text-emerald-800">US$5.53 sandbox payment verified</p>}
      </div>
      {phase !== "done" && <button type="button" disabled={busy || phase==="loading"} onClick={() => {
        if (phase==="failed") { setPhase("loading"); setAttempt(a => a+1); }
        else void pay();
      }} className="mt-3 w-full rounded-lg bg-[#102F50] px-2 py-3 text-sm font-semibold text-white hover:bg-[#194778] disabled:opacity-60">{label}</button>}
      <p className="mt-2 text-[11px] leading-4 text-[#425573]">Airwallex test cards only. This fixed US$5.53 test leaves your live order unpaid and does not book shipping.</p>
    </section>
  );
}
