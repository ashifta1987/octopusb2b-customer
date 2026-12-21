"use client";

import { createContext, useActionState, useState } from "react";

/**
 * Generic form wrapper for a Server Action that returns { ok, message }.
 * Shows a status line under the form; never renders a database error string
 * (actions log the real error server-side and return a calm sentence).
 */
export type FormState = { ok: boolean; message: string } | null;

export const DeliveryGate=createContext<((value:boolean)=>void)|null>(null);

export function ActionForm({
  action,
  children,
  submit,
  className = "",
  done,
  requireVerification = false,
  requireDelivery = false,
  blocked = false,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  children: React.ReactNode;
  submit: string;
  requireVerification?: boolean;
  requireDelivery?: boolean;
  blocked?: boolean;
  className?: string;
  /** Rendered instead of the form after a successful submit. */
  done?: React.ReactNode;
}) {
  const [confirmed,setConfirmed]=useState(false);
  const [state, run, pending] = useActionState<FormState, FormData>(action, null);
  if (state?.ok && done) return <>{done}<p role="status" className="mt-2 text-[12px] text-[#166534]">{state.message}</p></>;
  return (
    <form data-kyc={requireVerification ? "request" : undefined} action={run} className={className}>
      {requireDelivery ? <DeliveryGate.Provider value={setConfirmed}>{children}</DeliveryGate.Provider> : children}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending || blocked || (requireDelivery && !confirmed)}
          className="inline-flex h-9 items-center rounded-button bg-primary px-[13px] text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
        >
          {pending ? "Sending…" : submit}
        </button>
        {state && (
          <span role="status" className={`text-[12px] ${state.ok ? "text-[#166534]" : "text-[#854D0E]"}`}>
            {state.message}
          </span>
        )}
      </div>
    </form>
  );
}

export const field = "h-9 w-full rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]";
export const area = "w-full rounded-control border border-[#CBD2DC] bg-white px-2.5 py-2 text-[13px]";
export const lbl = "block text-[13px] font-semibold text-heading";
export const hint = "text-xs leading-5 text-slate-600";

export function Field({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className={lbl}>
        {label}
        {help && <span className={`block font-normal ${hint}`}>{help}</span>}
        <span className="mt-1 block">{children}</span>
      </label>
    </div>
  );
}
