"use client";

import { CountryPicker } from "@/components/country";
import { useState } from "react";
import { sampleId } from "@/lib/sample-route";
import { sampleSandboxOnly } from "@/lib/sample-mode";

type Choice = { id: string; label: string | null; prices: number[] };
export type SampleOffer = {
  unit_cents: number | null; sample_fee_cents: number | null;
  processing_cents: number | null; extra_cents: number | null; choices: Choice[] | null;
};
const cents = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const usd = (v: number) => "US$" + (v / 100).toFixed(2);
const field = "mt-1 h-12 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-base font-normal text-heading focus:border-primary";
const valid = (c: Choice) => c && sampleId.test(c.id) && Array.isArray(c.prices) && c.prices.length === 3 &&
  c.prices.every(v => cents(v) && v > 0);

export function GuestSample({id, offer, countries, country}: {
  id: string; offer: SampleOffer; countries: [string,string][]; country: string;
}) {
  const options = Array.isArray(offer.choices) ? offer.choices.filter(valid) : [];
  const [selected, setSelected] = useState(options[0]?.id ?? "");
  const [qty, setQty] = useState(1);
  const variant = options.find(c => c.id === selected);
  const {sample_fee_cents: fee, processing_cents: first, extra_cents: extra} = offer;
  if (!variant || !cents(fee) || !cents(first) || !cents(extra)) return (
    <p className="my-4 text-sm text-slate-600">
      {cents(offer.unit_cents) && offer.unit_cents > 0 && <>From {usd(offer.unit_cents)} per unit. </>}
      Sample pricing is unavailable for this product.
    </p>
  );
  const each = variant.prices[qty - 1];
  const goods = each * qty;
  const handling = first + extra * (qty - 1);
  return (
    <form action={"/dropshipping/" + id + "/sample/checkout"} method="get" className="space-y-4 text-sm font-semibold text-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-4">
        <p className="text-2xl font-bold tabular-nums">{usd(each)} <span className="text-sm font-normal text-slate-600">per unit</span></p>
        {sampleSandboxOnly && <span className="rounded-full bg-blue-50 px-3 py-1 text-xs text-navy">Test checkout</span>}
      </div>
      <h2 className="text-lg font-bold">Choose your sample</h2>
      <label className="block">Variant
        <select name="variant" value={selected} onChange={e => setSelected(e.target.value)} className={field}>
          {options.map((v, i) => <option key={v.id} value={v.id}>{v.label || "Option " + (i + 1)} · {usd(v.prices[qty - 1])}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
        <label>Quantity
          <select name="qty" value={qty} onChange={e => setQty(Number(e.target.value))} className={field}>
            {[1,2,3].map(n => <option key={n}>{n}</option>)}
          </select>
        </label>
        <label className="min-w-0">Ship to
          <span className="mt-1 block">
            <CountryPicker shipping name="country" label="Ship to" defaultValue={country} countries={countries} required/>
          </span>
        </label>
      </div>
      <dl className="space-y-2 rounded-xl bg-slate-50 p-4 font-normal tabular-nums text-slate-700" aria-live="polite">
        <div className="flex justify-between gap-2"><dt>Goods · {qty} × {usd(each)}</dt><dd>{usd(goods)}</dd></div>
        <div className="flex justify-between gap-2"><dt>Pick &amp; pack</dt><dd>{usd(handling)}</dd></div>
        <div className="flex justify-between gap-2"><dt>Sample fee</dt><dd>{usd(fee)}</dd></div>
        <div className="flex justify-between gap-2 border-t border-slate-200 pt-2 text-base font-bold text-heading">
          <dt>Subtotal</dt><dd>{usd(goods + handling + fee)}</dd>
        </div>
      </dl>
      <p className="font-normal leading-5 text-slate-600">Sign in with Google at checkout to check availability, delivery costs and applicable taxes.</p>
      <button type="submit" className="min-h-12 w-full rounded-lg bg-navy px-4 text-base font-semibold text-white hover:bg-primary">Continue to checkout →</button>
      {sampleSandboxOnly && <p className="text-xs font-normal leading-5 text-slate-600">Airwallex sandbox for approved testers only. No charge, wallet debit or shipment.</p>}
    </form>
  );
}
