"use client";

import { useActionState, useEffect, useState, startTransition } from "react";
import { estimateTrip, requestTrip, type EstimateResult } from "./actions";
import { dayAfter, problem, type TripInput } from "./rules";
import type { FormState } from "@/components/forms";
import { area, field, hint, lbl } from "@/components/forms";

function fmt(cents: number, currency: string) {
  const sym = currency === "USD" ? "US$" : currency;
  return `${sym} ${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function TripForm({
  projects,
  presetProject,
  retention,
}: {
  projects: { id: string; label: string }[];
  presetProject: string;
  retention: string;
}) {
  const [input, setInput] = useState<TripInput>({
    start: "",
    end: "",
    travellers: 2,
    visaLetters: 0,
    carDays: 0,
    airportPickups: 0,
    hotelHelp: true,
  });
  const [estimate, setEstimate] = useState<EstimateResult | null>(null);
  const today = new Date().toISOString().slice(0,10);
  const issue = problem(input, today);
  const [state, action, pending] = useActionState<FormState, FormData>(requestTrip, null);

  // Re-price whenever an input changes (debounced). Read-only call.
  useEffect(() => {
    if (issue) return;
    let current = true;
    const t = setTimeout(async () => {
      try {
        const result = await estimateTrip(input);
        if (current) setEstimate(result);
      } catch {
        if (current) setEstimate({ok:false,message:"Estimate unavailable. Please try again."});
      }
    }, 350);
    return () => { current = false; clearTimeout(t); };
  }, [input, issue]);

  const set = <K extends keyof TripInput>(k: K, v: TripInput[K]) => { setEstimate(null); setInput((p) => ({ ...p, [k]: v })); };
  const count = (n: number) => Array.from({ length: n + 1 }, (_, i) => i);

  return (
    <form data-kyc="trip" action={action} onSubmit={event => {
      event.preventDefault();
      if (pending || issue) return;
      const form = new FormData(event.currentTarget);
      startTransition(() => action(form));
    }} className="grid workspace-split gap-4">
      <div className="flex min-w-0 max-w-[760px] flex-col gap-4">
        <section className="rounded-card border border-line bg-white p-4">
          <h2 className="mb-3 text-[14px] font-[650] text-heading">Plan your factory visit</h2>
          <p className="mb-3 text-xs text-heading">Choose 1–30 days, including travel days, and up to 20 travellers. Arrival must be within the next 730 days.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className={lbl}>
              Project
              <span className={`block font-normal ${hint}`}>The visit is planned around this turnkey project.</span>
              <select name="project" required defaultValue={presetProject} className={`${field} mt-1`}>
                <option value="">Choose an open project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={lbl}>
              Travellers
              <span className={`block font-normal ${hint}`}>The day rate includes a set number of people; extra people are priced per day.</span>
              <select name="travellers" value={input.travellers} onChange={(e) => set("travellers", Number(e.target.value))} className={`${field} mt-1`}>
                {count(20).slice(1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className={lbl}>
              Arriving
              <input name="start" min={dayAfter(today,1)} max={dayAfter(today,730)} type="date" required value={input.start} onChange={(e) => set("start", e.target.value)} className={`${field} mt-1`} />
            </label>
            <label className={lbl}>
              Leaving
              <input name="end" min={input.start || dayAfter(today,1)} max={input.start ? dayAfter(input.start,29) : undefined} type="date" required value={input.end} onChange={(e) => set("end", e.target.value)} className={`${field} mt-1`} />
            </label>
          </div>
        </section>

        <section className="rounded-card border border-line bg-white p-4">
          <h2 className="mb-1 text-[14px] font-[650] text-heading">Extras</h2>
          <p className={`mb-3 ${hint}`}>Only what you choose is charged. Prices appear in the estimate.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className={lbl}>
              Visa invitation letters
              <select name="visa_letters" value={input.visaLetters} onChange={(e) => set("visaLetters", Number(e.target.value))} className={`${field} mt-1`}>
                {count(Math.max(input.travellers,input.visaLetters)).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className={lbl}>
              Car and driver, days
              <select name="car_days" value={input.carDays} onChange={(e) => set("carDays", Number(e.target.value))} className={`${field} mt-1`}>
                {count(30).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className={lbl}>
              Airport pick-ups
              <select name="airport_pickups" value={input.airportPickups} onChange={(e) => set("airportPickups", Number(e.target.value))} className={`${field} mt-1`}>
                {count(10).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className={lbl}>
              Hotel help
              <select name="hotel_help" value={input.hotelHelp ? "yes" : "no"} onChange={(e) => set("hotelHelp", e.target.value === "yes")} className={`${field} mt-1`}>
                <option value="yes">Yes, please</option>
                <option value="no">No thank you</option>
              </select>
            </label>
          </div>
        </section>

        <section className="rounded-card border border-line bg-white p-4">
          <h2 className="mb-1 text-[14px] font-[650] text-heading">Passports</h2>
          <p className="text-[12px] leading-5 text-[#6B7280]">
            Needed for the factory gate and the visa letter. You add them on the trip page once the request is in. {retention}
          </p>
        </section>

        <section className="rounded-card border border-line bg-white p-4">
          <label className={lbl}>
            Message to the trip desk
            <span className={`block font-normal ${hint}`}>Machines you want to see, languages spoken, dietary needs, mobility.</span>
            <textarea name="message" maxLength={2000} placeholder="Factories, equipment, preferred cities and meeting times" rows={4} className={`${area} mt-1`} />
          </label>
        </section>
      </div>

      <div className="flex flex-col gap-4">
        <section className="rounded-card border border-line bg-white p-4">
          <h2 className="mb-2 text-[14px] font-[650] text-heading">Estimate</h2>
          {!input.start || !input.end ? (
            <p className="text-[12px] text-[#6B7280]">Choose your dates to see the estimate.</p>
          ) : issue ? <p role="alert" className="text-xs text-amber-900">{issue}</p> : !estimate ? (
            <p className="text-[12px] text-[#6B7280]">Working it out…</p>
          ) : estimate && !estimate.ok ? (
            <p className="text-[12px] text-[#854D0E]">{estimate.message}</p>
          ) : estimate && estimate.ok ? (
            <>
              {estimate.lines.filter((l) => l.amountCents != null).length > 0 && (
                <ul className="mb-2 space-y-1 text-[13px]">
                  {estimate.lines
                    .filter((l) => l.amountCents != null)
                    .map((l, i) => (
                      <li key={i} className="flex justify-between gap-2">
                        <span className="text-[#6B7280]">{l.label ?? "Item"}</span>
                        <span className="tabular-nums text-heading">{l.amountCents === 0 ? "Free" : fmt(l.amountCents!, estimate.currency)}</span>
                      </li>
                    ))}
                </ul>
              )}
              <div className="flex justify-between border-t border-line pt-2 text-[13px]">
                <span className="font-semibold text-heading">Estimate</span>
                <span className="font-bold text-heading tabular-nums">
                  {estimate.totalCents != null ? fmt(estimate.totalCents, estimate.currency) : "confirmed by the trip desk"}
                </span>
              </div>
            </>
          ) : null}
          <p className="mt-2 text-[12px] text-[#6B7280]">
            Sending a request does not charge you. Wait for written confirmation of dates and fees before booking travel. Flights and hotel are yours to book.
          </p>
          <button
            type="submit"
            disabled={pending || !!issue || projects.length === 0}
            className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-button bg-primary px-[13px] text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
          >
            {pending ? "Sending…" : "Send the request"}
          </button>
          {state && (
            <p role="status" className={`mt-2 text-[12px] ${state.ok ? "text-[#166534]" : "text-[#854D0E]"}`}>
              {state.message}
            </p>
          )}
        </section>
      </div>
    </form>
  );
}
