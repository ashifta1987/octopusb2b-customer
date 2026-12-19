"use client";

import Link from "next/link";
import { startTransition, useActionState, useRef, useState } from "react";
import type { Draft } from "./drafts";
import { saveDraft, sendRfq, type ActionState } from "./actions";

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
  product, draft, savedAt,
  initialQty,
  countries,
  idem,
}: {
  product: Product; draft: Draft; savedAt: string;
  initialQty: number | null;
  countries: string[];
  idem: string;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(sendRfq, null);
  const [fileNote,setFileNote] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const [notice,setNotice]=useState(savedAt ? "Saved draft restored" : "");
  const [saving,setSaving]=useState(false);
  const [version,setVersion]=useState(savedAt);
  const [dirty, setDirty] = useState(false);
  const [qtyRaw, setQtyRaw] = useState(String(draft.qty ?? initialQty ?? product?.moq ?? ""));
  const qty = Number.parseInt(qtyRaw.replace(/[^\d]/g, ""), 10) || 0;
  const below = product ? qty > 0 && qty < product.moq : false;

  let unitCents: number | null = null;
  for (const t of product?.tiers ?? []) if (qty >= t.min_qty) unitCents = t.cents;
  const goods = unitCents != null ? unitCents * qty : null;

  return (
    <form data-kyc="rfq"
      ref={formRef}
      action={action}
      onSubmit={event=>{
        // Keep selected files and uncontrolled fields intact after a validation error.
        event.preventDefault();
        if(pending || saving) return;
        const payload = new FormData(event.currentTarget);
        startTransition(()=>action(payload));
      }}
      onChange={() => {setDirty(true);setNotice("");}}
      onReset={() => {
        const input=formRef.current?.elements.namedItem("files");
        if(input instanceof HTMLInputElement) input.setCustomValidity("");
        setFileNote("");
        setDirty(false);
        setQtyRaw(String(draft.qty ?? initialQty ?? product?.moq ?? ""));
      }}
    >
      <input type="hidden" name="draft_version" value={version} />
      {notice && <p role="status" className="mb-3 text-sm font-medium text-blue-900">{notice}</p>}
      <input type="hidden" name="idem" value={idem} />
      {product && <input type="hidden" name="product_id" value={product.id} />}

      {dirty && (
        // Save bar (BRIEF §5): navy strip at the top of a dirty form.
        <div role="status" className="sticky top-0 z-10 -mx-4 mb-4 flex flex-wrap items-center lg:-mx-6 gap-3 bg-navy px-6 py-2.5 text-[13px] text-white">
          <span className="font-semibold">Unsaved changes</span>
          <div className="grow" />
          <button type="reset" className="rounded-button px-3 py-1.5 font-semibold text-white/80 hover:bg-white/10">
            Discard
          </button>
          <button type="button" disabled={saving || pending} className="rounded-button border border-white/40 px-3 py-1.5 font-semibold"
            onClick={async()=>{
              if(!formRef.current) return;
              setSaving(true);
              try {
                const data = new FormData(formRef.current);
                data.delete("files");
                const result=await saveDraft(data);
                if(typeof result==="string") setNotice(result);
                else {setNotice(fileNote ? "Draft text saved. Reattach files if you leave this page." : "Draft saved");setVersion(result.version);setDirty(false);}
              } catch {setNotice("Draft could not be saved. Please retry.");}
              finally {setSaving(false);}
            }}>
            {saving ? "Saving…" : "Save draft"}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">Request a quote</h1>
        <span className="rounded-full bg-[#F1F3F7] px-2.5 py-0.5 text-[11px] font-semibold text-[#3F3F46]">Draft</span>
        <div className="grow" />
        <button
          type="submit"
          disabled={pending || saving}
          className="inline-flex h-9 items-center rounded-button bg-primary px-[13px] text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
        >
          {pending ? "Sending…" : "Send RFQ"}
        </button>
      </div>
      {state && !state.ok && (
        <p role="alert" className="mt-2 text-[13px] text-[#854D0E]">
          {state.message}
        </p>
      )}

      <div className="mt-4 grid workspace-split gap-4">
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
                  <input id="title" name="title" defaultValue={draft.title} required placeholder="What should the factory make?" className={`${input} mt-1`} />
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 @min-[460px]/workspace:grid-cols-2">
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
                  <input id="target" name="target" defaultValue={draft.target} inputMode="decimal" placeholder="optional" className={`${input} mt-1 tabular-nums`} />
                </div>
              </div>
              <div>
                <label htmlFor="spec" className={label}>
                  Packaging and customisation
                </label>
                <textarea
                  id="spec"
                  name="spec" defaultValue={draft.spec}
                  rows={3}
                  placeholder="Logo, colours, retail box, units per carton…"
                  className="mt-1 w-full rounded-control border border-[#CBD2DC] bg-white px-2.5 py-2 text-[13px]"
                />
              </div>
              <div>
                <label className={label} htmlFor="rfq-files">Drawings, photos or specifications (optional)</label>
                <div className="relative mt-2 flex min-h-12 flex-wrap items-center justify-center gap-2 rounded-xl border border-dashed border-slate-400 bg-slate-50 px-2 py-3 focus-within:ring-2 focus-within:ring-indigo-500">
                  <span aria-hidden="true" className="rounded-lg bg-navy px-3 py-2 text-sm font-semibold text-white">{fileNote ? "Replace files" : "Choose files"}</span>
                  <span aria-hidden="true" className="text-xs text-slate-600">PDF · JPG · PNG</span>
                <input id="rfq-files" type="file" name="files" multiple accept=".pdf,.png,.jpg,.jpeg"
                  aria-describedby="file-help file-note"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  onChange={event => {
                    const input=event.currentTarget;
                    const selected=Array.from(input.files ?? []);
                    const bytes=selected.reduce((n,f)=>n+f.size,0);
                    const problem=selected.length>4 || bytes>2097152 ? "Select up to four files totalling 2 MB or less."
                      : selected.some(f=>f.size<8 || !/\.(pdf|png|jpe?g)$/i.test(f.name)) ? "Choose a non-empty PDF, JPG or PNG." : "";
                    input.setCustomValidity(problem);
                    setFileNote(problem || selected.map(f=>f.name).join(" · "));
                  }} />
                </div>
                <p className={help} id="file-help">Up to 4 files · PDF, JPG or PNG · 2 MB combined. Files are sent with the RFQ and excluded from saved drafts.</p>
                <p id="file-note" role="status" className="break-words text-xs font-medium">{fileNote}</p>
                {fileNote && <button type="button" className="min-h-10 text-sm underline" onClick={()=>{
                  const input=formRef.current?.elements.namedItem("files");
                  if(input instanceof HTMLInputElement){input.value="";input.setCustomValidity("");}
                  setFileNote("");
                }}>Clear files</button>}
              </div>
              <div>
                <label className={label} htmlFor="reference">Product or artwork link (optional)</label>
                <input type="url" name="reference" id="reference" defaultValue={draft.reference}
                  maxLength={1500} placeholder="https://" className={`${input} mt-1`} aria-describedby="reference-help" />
                <div id="reference-help" className={help}>
                  Share a view-only HTTPS link for other formats or larger files.
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-card border border-line bg-white p-4">
            <h2 className="mb-3 text-[14px] font-[650] text-heading">Where it goes</h2>
            <div className="grid grid-cols-1 gap-3 @min-[460px]/workspace:grid-cols-2">
              <div>
                <label htmlFor="city" className={label}>
                  Destination port or city
                </label>
                <input id="city" name="city" defaultValue={draft.city} placeholder="e.g. Jebel Ali" className={`${input} mt-1`} />
              </div>
              <div>
                <label htmlFor="country" className={label}>
                  Country
                </label>
                <input id="country" name="country" defaultValue={draft.country} list="rfq-countries" required placeholder="e.g. AE" className={`${input} mt-1`} />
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
                <input id="needed_by" name="needed_by" defaultValue={draft.needed_by} type="date" className={`${input} mt-1`} />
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
                  <input type="radio" name="incoterm" value="" defaultChecked={draft.incoterm!=="DDP"} className="mt-1" />
                  <span>
                    <span className="font-semibold text-heading">As the factory quotes</span>
                    {product?.incoterm && <span className="text-[#6B7280]"> — this factory lists {product.incoterm}</span>}
                  </span>
                </label>
                <label className="flex items-start gap-2">
                  <input type="radio" name="incoterm" value="DDP" defaultChecked={draft.incoterm==="DDP"} className="mt-1" />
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
      </div>
    </form>
  );
}
