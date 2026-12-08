"use client";

import { useActionState } from "react";
import { declineQuote, type ActionState } from "./actions";

export function DeclineForm({ quoteId, code }: { quoteId: string; code: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(declineQuote, null);
  if (state?.ok) {
    return (
      <p role="status" className="text-[13px] text-[#166534]">
        {state.message}
      </p>
    );
  }
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="quote_id" value={quoteId} />
      <input type="hidden" name="code" value={code} />
      <label htmlFor="reason" className="block text-[11px] text-[#6B7280]">
        Reason (optional)
      </label>
      <textarea
        id="reason"
        name="reason"
        rows={2}
        className="w-full rounded-control border border-[#CBD2DC] bg-white px-2.5 py-2 text-[13px]"
      />
      <label className="flex items-center gap-2 text-[12px] text-[#374151]">
        <input type="checkbox" name="confirm" value="yes" /> I understand re-opening means re-pricing.
      </label>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-9 items-center rounded-button border border-[#E0263C] bg-white px-[13px] text-[13px] font-semibold text-[#E0263C] hover:bg-[#FEF2F2] disabled:opacity-60"
      >
        {pending ? "Declining…" : "Decline quote"}
      </button>
      {state && !state.ok && (
        <p role="status" className="text-[12px] text-[#854D0E]">
          {state.message}
        </p>
      )}
    </form>
  );
}
