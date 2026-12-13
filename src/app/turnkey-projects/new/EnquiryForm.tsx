"use client";
import { useActionState, startTransition } from "react";
import { submitEnquiry } from "./actions";

export function EnquiryForm({children}: {children: React.ReactNode}) {
  const [state, send, pending] = useActionState(submitEnquiry, null);
  return <form action={send} onSubmit={event => {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    startTransition(() => send(form));
  }}>
    <fieldset disabled={pending} className="min-w-0">{children}</fieldset>
    {state && !pending && <p role="alert" className="my-3 text-sm text-red-800">{state.message}</p>}
    <button disabled={pending} className="mt-4 rounded-button bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
      {pending ? "Sending…" : "Send enquiry"}
    </button>
  </form>;
}
