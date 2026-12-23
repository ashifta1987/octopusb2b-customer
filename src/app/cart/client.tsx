"use client";

import { CountryField, PortField } from "@/components/country";
import {measureCart} from "@/lib/quality";
import { useActionState, useState } from "react";
import { submitList, updateLine, type ActionState } from "./actions";

const input = "h-9 rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]";

export function LineForm({
  item,
  qty,
  targetMinor,
  customisation,
}: {
  item: string;
  qty: number;
  targetMinor: number | null;
  customisation: string | null;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>((state,form)=>measureCart(()=>updateLine(state,form)), null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="item" value={item} />
      <div>
        <label className="block text-[11px] text-[#6B7280]" htmlFor={`q-${item}`}>
          Quantity
        </label>
        <input id={`q-${item}`} name="qty" inputMode="numeric" defaultValue={qty} className={`${input} mt-1 w-28 tabular-nums`} />
      </div>
      <div>
        <label className="block text-[11px] text-[#6B7280]" htmlFor={`t-${item}`}>
          Target (US$ / unit)
        </label>
        <input
          id={`t-${item}`}
          name="target"
          inputMode="decimal"
          defaultValue={targetMinor != null ? (targetMinor / 100).toFixed(2) : ""}
          placeholder="optional"
          className={`${input} mt-1 w-28 tabular-nums`}
        />
      </div>
      <div className="min-w-[200px] flex-1">
        <label className="block text-[11px] text-[#6B7280]" htmlFor={`c-${item}`}>
          Packaging and customisation
        </label>
        <input id={`c-${item}`} name="customisation" defaultValue={customisation ?? ""} className={`${input} mt-1 w-full`} />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-9 items-center rounded-button border border-[#CBD2DC] bg-white px-3 text-[13px] font-semibold text-[#374151] hover:bg-[#F8F9FB] disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save line"}
      </button>
      {state && (
        <span role="status" className={`text-[12px] ${state.ok ? "text-[#166534]" : "text-[#854D0E]"}`}>
          {state.message}
        </span>
      )}
    </form>
  );
}

export function SubmitForm({ countries, idem }: { countries: string[]; idem: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(submitList, null);
  const [country, setCountry] = useState("");
  return (
    <form data-kyc="rfq" action={action} id="send-rfq" className="scroll-mt-6 space-y-3">
      <input type="hidden" name="idem" value={idem} />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <div>
          <label htmlFor="country" className="block text-[11px] text-[#6B7280]">
            Destination country
          </label>
          <div className="mt-1">
            <CountryField id="country" name="country" label="Destination country" required preferred={countries} value={country} onChange={setCountry} />
          </div>
        </div>
        <div>
          <label htmlFor="city" className="block text-[11px] text-[#6B7280]">
            Port or city
          </label>
          <div className="mt-1"><PortField id="city" name="city" country={country} className={`${input} w-full`} onPick={(p) => setCountry(p.country)} /></div>
        </div>
        <div>
          <label htmlFor="terms" className="block text-[11px] text-[#6B7280]">
            Delivery terms
          </label>
          <select id="terms" name="terms" defaultValue="" className={`${input} mt-1 w-full`}>
            <option value="">As each factory quotes</option>
            <option value="EXW">EXW</option>
            <option value="FOB">FOB</option>
            <option value="CIF">CIF</option>
            <option value="DDP">DDP</option>
          </select>
        </div>
        <div>
          <label htmlFor="needed_by" className="block text-[11px] text-[#6B7280]">
            Needed by
          </label>
          <input id="needed_by" name="needed_by" type="date" className={`${input} mt-1 w-full`} />
        </div>
        <div className="lg:col-span-2">
          <label htmlFor="notes" className="block text-[11px] text-[#6B7280]">
            Anything else
          </label>
          <input id="notes" name="notes" className={`${input} mt-1 w-full`} />
        </div>
      </div>
      <label className="flex items-start gap-2 text-[13px] text-[#374151]">
        <input type="checkbox" name="consolidate" value="yes" defaultChecked className="mt-1" />
        <span>Consolidate into one shipment where the factory allows it</span>
      </label>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-12 w-full items-center justify-center rounded-button bg-primary px-[13px] text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
      >
        {pending ? "Sending…" : "Request one quote"}
      </button>
      {state && !state.ok && (
        <p role="status" className="text-[12px] text-[#854D0E]">
          {state.message}
        </p>
      )}
    </form>
  );
}
