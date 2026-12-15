"use client";

import { draftFields, readDraft } from "./draft";
import Link from "next/link";
import { startTransition, useActionState, useRef, useState } from "react";
import { sendRfq, type ActionState } from "./actions";

type Product = {
  id: string;
  title: string;
  moq: number;
  unit: string;
  incoterm: string | null;
  tiers: { min_qty: number; cents: number }[];
} | null;

const input = "h-9 w-full rounded-control border border-[#CBD2DC] bg-white px-2.5 text-[13px]";
const label = "block text-[12px] font-semibold text-heading";
const help = "text-[11px] text-[#6B7280]";

function usd(c: number) {
  return `US$ ${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function RfqForm({
  product,
  draftKey,
  initialQty,
  countries,
  idem,
}: {
  draftKey: string;
  product: Product;
  initialQty: number | null;
  countries: string[];
  idem: string;
}) {
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(async (prev, data) => {
    const result = await sendRfq(prev, data);
    if (result?.ok) {
      if (editing) {
        try { sessionStorage.removeItem(draftKey); } catch { /* The RFQ was already sent. */ }
      }
      window.location.assign("/requests?path=rfq");
    }
    return result;
  }, null);
  const formRef = useRef<HTMLFormElement>(null);
  const [dirty, setDirty] = useState(false);
  const [qtyRaw, setQtyRaw] = useState(String(initialQty ?? product?.moq ?? ""));
  const qty = Number.parseInt(qtyRaw.replace(/[^\d]/g, ""), 10) || 0;
  const below = product ? qty > 0 && qty < product.moq : false;

  function manageDraft(action: "save" | "resume" | "delete") {
    const form = formRef.current;
    if (!form || pending) return;
    try {
      const existing = readDraft(sessionStorage.getItem(draftKey), Date.now());
      if (action === "save") {
        if (existing && !editing && !window.confirm("Replace the saved draft for this product or request?")) return;
        sessionStorage.setItem(draftKey, JSON.stringify({ saved: Date.now(), values: draftFields(new FormData(form)) }));
        setEditing(true);
        setDirty(false);
        setNotice("Draft saved in this tab for 8 hours. Nothing sent.");
        return;
      }
      if (!existing) {
        sessionStorage.removeItem(draftKey);
        setNotice("No saved draft for this request.");
        return;
      }
      if (action === "delete") {
        if (!window.confirm("Delete the saved draft? The current form will stay open.")) return;
        sessionStorage.removeItem(draftKey);
        if (editing) setDirty(true);
        setEditing(false);
        setNotice("Draft deleted.");
        return;
      }
      if (dirty && !window.confirm("Replace your unsaved changes with the draft?")) return;
      for (const [name, value] of Object.entries(existing)) {
        const control = form.elements.namedItem(name);
        if (name === "qty") setQtyRaw(value);
        else if (control instanceof RadioNodeList) {
          for (const item of Array.from(control)) {
            if (item instanceof HTMLInputElement) item.checked = item.value === value;
          }
        } else if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) control.value = value;
      }
      setEditing(true);
      setDirty(false);
      setNotice("Draft restored. Check the details before sending.");
    } catch {
      setNotice("Cannot access drafts. Check your browser storage.");
    }
  }

  let unitCents: number | null = null;
  for (const t of product?.tiers ?? []) if (qty >= t.min_qty) unitCents = t.cents;
  const goods = unitCents != null ? unitCents * qty : null;

  return (
    <form data-kyc="rfq"
      ref={formRef}
      onSubmit={event => {
        event.preventDefault();
        if (pending || state?.ok) return;
        // Keep uncontrolled fields intact when validation or the server rejects the RFQ.
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      }}
      onChange={() => { setDirty(true); setNotice(""); }}
      onReset={() => {
        setEditing(false);
        setNotice("");
        setDirty(false);
        setQtyRaw(String(initialQty ?? product?.moq ?? ""));
      }}
    >
      <input type="hidden" name="idem" value={idem} />
      {product && <input type="hidden" name="product_id" value={product.id} />}

      {dirty && (
        // Save bar (BRIEF §5): navy strip at the top of a dirty form.
        <div role="status" className="sticky top-0 z-10 -mx-4 mb-4 flex flex-wrap items-center lg:-mx-6 gap-3 bg-navy px-6 py-2.5 text-[13px] text-white">
          <span className="font-semibold">Unsaved changes</span>
          <div className="grow" />
          <button type="reset" disabled={pending} className="rounded-button px-3 py-1.5 font-semibold text-white/80 hover:bg-white/10">
            Discard
          </button>
          <button type="button" disabled={pending} onClick={() => manageDraft("save")} className="rounded-button border border-white/50 px-3 py-1.5 font-semibold text-white">
            Save draft
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">Request a quote</h1>
        <span className="rounded-full bg-[#F1F3F7] px-2.5 py-0.5 text-[11px] font-semibold text-[#3F3F46]">Draft</span>
        <div className="grow" />
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-9 items-center rounded-button bg-primary px-[13px] text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
        >
          {pending ? "Sending…" : "Send RFQ"}
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <button type="button" disabled={pending} className="font-semibold text-primary underline" onClick={() => manageDraft("resume")}>Resume draft</button>
        <button type="button" disabled={pending} className="font-semibold text-red-800 underline" onClick={() => manageDraft("delete")}>Delete draft</button>
        <span role="status">{notice || "One draft per product or custom request. This tab only, for 8 hours."}</span>
      </div>
      {state && !state.ok && (
        <p role="alert" className="mt-2 text-[13px] text-[#854D0E]">
          {state.message}
        </p>
      )}

      <fieldset className="mt-4 grid min-w-0 workspace-split gap-4" disabled={pending || state?.ok}>
        <legend className="sr-only">Request details</legend>
        <div className="flex max-w-[760px] min-w-0 flex-col gap-4">
          <section className="rounded-card border border-line bg-white p-4">
            <h2 className="mb-3 text-[14px] font-[650] text-heading">What you need</h2>
            <div className="space-y-3">
              <div>
                <label htmlFor="title" className={label}>
                  Product
                </label>
                {product ? (
                  <div className="mt-1 flex items-center justify-between rounded-control border border-line bg-[#FAFBFC] px-2.5 py-2 text-[13px]">
                    <span className="truncate text-heading">{product.title}</span>
                    <Link href="/rfq" className="ml-3 whitespace-nowrap text-[12px] font-semibold text-primary">
                      Something else
                    </Link>
                  </div>
                ) : (
                  <input id="title" name="title" required placeholder="What should the factory make?" className={`${input} mt-1`} />
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="qty" className={label}>
                    Quantity
                  </label>
                  {product && <div className={help}>MOQ is {product.moq.toLocaleString()} {product.unit}</div>}
                  <input
                    id="qty"
                    name="qty"
                    inputMode="numeric"
                    required
                    value={qtyRaw}
                    onChange={(e) => setQtyRaw(e.target.value)}
                    aria-describedby="qtyhelp"
                    className={`${input} mt-1 tabular-nums ${below ? "border-[#E0263C]" : ""}`}
                  />
                  {below && (
                    <div id="qtyhelp" className="mt-1 text-[12px] text-[#B91C1C]">
                      Raise this to {product!.moq.toLocaleString()} {product!.unit}, or{" "}
                      <Link href="/pools" className="font-semibold text-primary">
                        join an MOQ pool
                      </Link>{" "}
                      instead.
                    </div>
                  )}
                </div>
                <div>
                  <label htmlFor="target" className={label}>
                    Your target price (US$ per unit)
                  </label>
                  <div className={help}>We negotiate against this</div>
                  <input id="target" name="target" inputMode="decimal" placeholder="optional" className={`${input} mt-1 tabular-nums`} />
                </div>
              </div>
              <div>
                <label htmlFor="spec" className={label}>
                  Packaging and customisation
                </label>
                <textarea
                  id="spec"
                  name="spec"
                  rows={3}
                  placeholder="Logo, colours, retail box, units per carton…"
                  className="mt-1 w-full rounded-control border border-[#CBD2DC] bg-white px-2.5 py-2 text-[13px]"
                />
              </div>
              <div>
                <span className={label}>Attachments</span>
                {/* STUB: neither RFQ function takes files. See GAPS.md. */}
                <div className={help}>
                  File upload is not available on RFQs yet. Send drawings or artwork through Support after you submit.
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-card border border-line bg-white p-4">
            <h2 className="mb-3 text-[14px] font-[650] text-heading">Where it goes</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="city" className={label}>
                  Destination port or city
                </label>
                <input id="city" name="city" placeholder="e.g. Jebel Ali" className={`${input} mt-1`} />
              </div>
              <div>
                <label htmlFor="country" className={label}>
                  Country
                </label>
                <input id="country" name="country" list="rfq-countries" required placeholder="e.g. AE" className={`${input} mt-1`} />
                <datalist id="rfq-countries">
                  {countries.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div>
                <label htmlFor="needed_by" className={label}>
                  Needed by
                </label>
                <input id="needed_by" name="needed_by" type="date" className={`${input} mt-1`} />
              </div>
            </div>
            <fieldset className="mt-4">
              <legend className={label}>Delivery terms</legend>
              <p className={help}>
                Each factory quotes its own Incoterm. DDP is your call: the duty is paid by our shipping partner inside
                the shipping price, not charged by Octopus.
              </p>
              <div className="mt-2 space-y-2 text-[13px]">
                <label className="flex items-start gap-2">
                  <input type="radio" name="incoterm" value="" defaultChecked className="mt-1" />
                  <span>
                    <span className="font-semibold text-heading">As the factory quotes</span>
                    {product?.incoterm && <span className="text-[#6B7280]"> — this factory lists {product.incoterm}</span>}
                  </span>
                </label>
                <label className="flex items-start gap-2">
                  <input type="radio" name="incoterm" value="DDP" className="mt-1" />
                  <span>
                    <span className="font-semibold text-heading">DDP, delivered duty paid</span>
                    <span className="block text-[12px] text-[#6B7280]">We handle duty and last mile.</span>
                  </span>
                </label>
              </div>
            </fieldset>
          </section>
        </div>

        <div className="flex flex-col gap-4">
          <section className="rounded-card border border-line bg-white p-4">
            <h2 className="mb-2 text-[14px] font-[650] text-heading">What happens next</h2>
            <ol className="list-decimal space-y-1.5 pl-4 text-[12px] leading-5 text-[#374151]">
              <li>Octopus quotes up to three factories against your target.</li>
              <li>You get one quote to accept or decline. It carries a validity date.</li>
              <li>On acceptance we issue a PI. 30% from your wallet locks the order.</li>
              <li>70% falls due before shipment, after QC passes and before the bill of lading.</li>
            </ol>
          </section>
          <section className="rounded-card border border-line bg-white p-4">
            <h2 className="mb-2 text-[14px] font-[650] text-heading">Indicative total</h2>
            <div className="space-y-1.5 text-[13px]">
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Goods{qty ? `, ${qty.toLocaleString()} ${product?.unit ?? "units"}` : ""}</span>
                <span className="font-semibold text-heading tabular-nums">{goods != null ? usd(goods) : "on quote"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280]">Freight</span>
                <span className="text-heading">quoted</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6B7280]">30% to lock</span>
                <span className="font-semibold text-heading tabular-nums">{goods != null ? usd(Math.round(goods * 0.3)) : "—"}</span>
              </div>
            </div>
            <p className="mt-2 text-[12px] text-[#6B7280]">Goods only, at the published tier price. The RFQ sets the real figure.</p>
          </section>
        </div>
      </fieldset>
    </form>
  );
}
