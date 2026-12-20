"use client";

import { CountryField, CountryText, PortField } from "@/components/country";
import { Photo } from "@/components/catalogue/Photo";
import Link from "next/link";
import { startTransition, useActionState, useRef, useState } from "react";
import type { Draft } from "./drafts";
import { saveDraft, sendRfq, type ActionState } from "./actions";

type Product = {
  id: string;
  slug: string | null;
  title: string;
  image_url: string | null;
  description: string | null;
  moq: number;
  unit: string;
  incoterm: string | null;
  hs_code: string | null;
  origin_country: string | null;
  lead_time_days: number | null;
  product_size_mm: string | null;
  carton_size_mm: string | null;
  qty_per_carton: string | null;
  gross_weight: string | number | null;
  net_weight: string | number | null;
  min_price_usd_cents: number | null;
  ready_to_ship: boolean | null;
  specs: { name: string; value: string }[];
  tiers: { min_qty: number; cents: number }[];
} | null;

const input = "h-11 w-full rounded-control border border-[#CBD2DC] bg-white px-3 text-[14px] focus:border-primary";
const label = "block text-[13px] font-semibold text-heading";
const help = "text-[12px] leading-[18px] text-[#6B7280]";
const card = "rounded-card border border-line bg-white p-5";
const chip = "inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-semibold";

function usd(c: number) {
  return `US$ ${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function cartonCount(v: string | null) {
  const n = Number.parseInt((v ?? "").replace(/[^\d]/g, ""), 10);
  return n > 0 ? n : null;
}
function featureLines(description: string | null) {
  if (!description) return [];
  return description
    .split(/\s*(?:\d+\.\s+|\n+|;\s+)/)
    .map((s) => s.replace(/\.$/, "").trim())
    .filter((s) => s.length > 6 && s.length < 140)
    .slice(0, 6);
}

const Icon = ({ d, className = "text-[#15803d]" }: { d: string; className?: string }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className}`}><path d={d} /></svg>
);

export function RfqForm({
  product, draft, savedAt,
  initialQty,
  countries,
  ports = [],
  idem,
}: {
  product: Product; draft: Draft; savedAt: string;
  initialQty: number | null;
  countries: string[];
  ports?: string[];
  idem: string;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(sendRfq, null);
  const [fileNote, setFileNote] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const [notice, setNotice] = useState(savedAt ? "Saved draft restored" : "");
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(savedAt);
  const [dirty, setDirty] = useState(false);
  const [country, setCountry] = useState(draft.country ?? "");
  const [incoterm, setIncoterm] = useState(draft.incoterm === "DDP" ? "DDP" : "");
  const [targetRaw, setTargetRaw] = useState(draft.target ?? "");
  const [qtyRaw, setQtyRaw] = useState(String(draft.qty ?? initialQty ?? product?.moq ?? ""));
  const qty = Number.parseInt(qtyRaw.replace(/[^\d]/g, ""), 10) || 0;
  const moq = product?.moq ?? 1;
  const below = product ? qty > 0 && qty < product.moq : false;

  let unitCents: number | null = null;
  for (const t of product?.tiers ?? []) if (qty >= t.min_qty) unitCents = t.cents;
  const fromCents = product?.tiers[0]?.cents ?? product?.min_price_usd_cents ?? null;
  const goods = unitCents != null ? unitCents * qty : null;
  const target = Number.parseFloat(targetRaw.replace(/[^\d.]/g, ""));
  const hasTarget = Number.isFinite(target) && target > 0;
  const perCarton = cartonCount(product?.qty_per_carton ?? null);
  const cartons = perCarton && qty ? Math.ceil(qty / perCarton) : null;
  const features = featureLines(product?.description ?? null);
  const step = Math.max(1, Math.round(moq / 6 / 100) * 100 || 100);
  const presets = [...new Set([moq, moq * 2, moq * 3, moq * 5].map((n) => Math.round(n)))];

  const touch = () => { setDirty(true); setNotice(""); };
  const setQty = (n: number) => { setQtyRaw(String(Math.max(1, n))); touch(); };

  return (
    <form data-kyc="rfq"
      ref={formRef}
      action={action}
      onSubmit={event => {
        // Keep selected files and uncontrolled fields intact after a validation error.
        event.preventDefault();
        if (pending || saving) return;
        const payload = new FormData(event.currentTarget);
        startTransition(() => action(payload));
      }}
      onChange={touch}
      onReset={() => {
        const input = formRef.current?.elements.namedItem("files");
        if (input instanceof HTMLInputElement) input.setCustomValidity("");
        setFileNote("");
        setDirty(false);
        setQtyRaw(String(draft.qty ?? initialQty ?? product?.moq ?? ""));
        setTargetRaw(draft.target ?? "");
        setCountry(draft.country ?? "");
        setIncoterm(draft.incoterm === "DDP" ? "DDP" : "");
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
            onClick={async () => {
              if (!formRef.current) return;
              setSaving(true);
              try {
                const data = new FormData(formRef.current);
                data.delete("files");
                const result = await saveDraft(data);
                if (typeof result === "string") setNotice(result);
                else { setNotice(fileNote ? "Draft text saved. Reattach files if you leave this page." : "Draft saved"); setVersion(result.version); setDirty(false); }
              } catch { setNotice("Draft could not be saved. Please retry."); }
              finally { setSaving(false); }
            }}>
            {saving ? "Saving…" : "Save draft"}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">Request a quote</h1>
        <span className="rounded-full bg-[#F1F3F7] px-2.5 py-0.5 text-[11px] font-semibold text-[#3F3F46]">{version ? "Draft saved" : "Draft"}</span>
        <div className="grow" />
        <button
          type="submit"
          disabled={pending || saving}
          className="inline-flex h-10 items-center gap-2 rounded-button bg-primary px-4 text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
        >
          {pending ? "Sending…" : "Send request"}
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 11L11 3M5 3h6v6" /></svg>
        </button>
      </div>
      <p className="mt-2 text-[13px] leading-5 text-[#4B5563]">
        Octopus quotes up to three verified factories against your target price. One quote comes back, QC is done before you pay the balance, and Octopus invoices you — never the factory.
      </p>
      {state && !state.ok && (
        <p role="alert" className="mt-2 rounded-control border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[13px] text-[#854D0E]">
          {state.message}
        </p>
      )}

      <div className="mt-4 grid workspace-split gap-4">
        <div className="flex min-w-0 flex-col gap-4">

          {/* ---------- Product ---------- */}
          <section className={`${card} p-0`}>
            {product ? (
              <>
                <div className="flex flex-col gap-5 p-5 sm:flex-row">
                  <div className="h-44 w-full shrink-0 overflow-hidden rounded-xl border border-line bg-slate-50 sm:h-52 sm:w-52">
                    {product.image_url
                      ? <Photo key={product.image_url} src={product.image_url} alt={product.title} sizes="(min-width:640px) 208px, 90vw" className="h-full w-full bg-white object-contain" />
                      : <span className="grid h-full place-items-center text-xs text-slate-500">No product photo</span>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {product.hs_code && <span className={`${chip} bg-[#F1F3F7] text-[#1F2A44]`}>HS {product.hs_code}</span>}
                      {product.origin_country && <span className={`${chip} bg-[#F1F3F7] text-[#1F2A44]`}>Origin · <CountryText value={product.origin_country} /></span>}
                      {product.incoterm && <span className={`${chip} bg-[#ecfdf3] text-[#15803d]`}>{product.incoterm} China</span>}
                      {product.ready_to_ship && <span className={`${chip} bg-[#eef3ff] text-[#1d4ed8]`}>Ready to ship</span>}
                    </div>
                    <h2 className="text-[18px] font-bold leading-6 text-heading [overflow-wrap:anywhere]">{product.title}</h2>
                    <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
                      <span className="text-[13px] text-[#6B7280]">From</span>
                      <span className="text-[28px] font-extrabold tracking-tight text-heading tabular-nums">{fromCents != null ? usd(fromCents).replace("US$ ", "US$") : "on quote"}</span>
                      <span className="text-[13px] text-[#6B7280]">per {product.unit}{product.incoterm ? ` · ${product.incoterm} China` : ""}</span>
                    </div>
                    <ul className="mt-3 grid grid-cols-1 gap-x-5 gap-y-1.5 text-[13px] text-[#1F2A44] sm:grid-cols-2">
                      <li className="flex items-center gap-2"><Icon d="M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10" />MOQ {product.moq.toLocaleString()} {product.unit}</li>
                      <li className="flex items-center gap-2"><Icon d="M3 7h11v8H3zM14 10h4l3 3v2h-7zM7 18a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM18 18a1.5 1.5 0 100-3 1.5 1.5 0 000 3z" />Factory quotes {product.incoterm || "its own Incoterm"}</li>
                      <li className="flex items-center gap-2"><Icon d="M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2" className={product.lead_time_days ? "text-[#15803d]" : "text-[#b45309]"} />Lead time · {product.lead_time_days ? `${product.lead_time_days} days` : "on quote"}</li>
                      {perCarton && <li className="flex items-center gap-2"><Icon d="M4 8h16v12H4zM4 8l2-4h12l2 4M10 12h4" />{perCarton} {product.unit} per carton</li>}
                      <li className="flex items-center gap-2"><Icon d="M4 12h16M12 4v16" className="text-[#6B7280]" />Samples available</li>
                      <li className="flex items-center gap-2"><Icon d="M4 13l5 5L20 7" />Inspected before you pay the balance</li>
                    </ul>
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                      {product.slug && <Link href={`/sourcing/${product.slug}`} className="font-semibold text-primary underline-offset-2 hover:underline">View full product page</Link>}
                      <Link href="/rfq" className="font-semibold text-primary underline-offset-2 hover:underline">Choose a different product</Link>
                    </div>
                  </div>
                </div>

                {(product.specs.length > 0 || features.length > 0 || product.product_size_mm || product.carton_size_mm) && (
                  <div className="grid grid-cols-1 border-t border-line sm:grid-cols-2">
                    <div className="p-5 sm:border-r sm:border-line">
                      <h3 className="mb-2.5 text-[11px] font-bold uppercase tracking-[.06em] text-[#6B7280]">Specifications</h3>
                      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
                        {product.specs.map((s) => (
                          <SpecRow key={s.name} name={s.name} value={s.value} />
                        ))}
                        {product.product_size_mm && <SpecRow name="Product size" value={`${product.product_size_mm.replace(/\*/g, " × ")}${/mm/i.test(product.product_size_mm) ? "" : " mm"}`} />}
                        {product.carton_size_mm && <SpecRow name="Carton" value={`${perCarton ? `${perCarton} ${product.unit} · ` : ""}${product.carton_size_mm.replace(/\*/g, " × ")}${/mm/i.test(product.carton_size_mm) ? "" : " mm"}`} />}
                        {product.gross_weight && <SpecRow name="Gross weight" value={String(product.gross_weight)} />}
                        {product.net_weight && <SpecRow name="Net weight" value={String(product.net_weight)} />}
                        {product.hs_code && <SpecRow name="HS code" value={product.hs_code} />}
                      </dl>
                    </div>
                    <div className="border-t border-line p-5 sm:border-t-0">
                      <h3 className="mb-2.5 text-[11px] font-bold uppercase tracking-[.06em] text-[#6B7280]">Key features</h3>
                      {features.length > 0 ? (
                        <ul className="list-disc space-y-1 pl-4 text-[13px] leading-5 text-[#1F2A44]">
                          {features.map((f) => <li key={f}>{f}</li>)}
                        </ul>
                      ) : <p className={help}>The factory’s full description is on the product page.</p>}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="p-5">
                <h2 className="mb-3 text-[15px] font-[650] text-heading">What you need</h2>
                <label htmlFor="title" className={label}>Product</label>
                <input id="title" name="title" defaultValue={draft.title} required placeholder="What should the factory make?" className={`${input} mt-1`} />
                <p className={`${help} mt-1`}>Not in the catalogue? Describe it here and attach drawings below. Or <Link href="/sourcing" className="font-semibold text-primary">browse products</Link>.</p>
              </div>
            )}
          </section>

          {/* ---------- Quantity & target ---------- */}
          <section className={card}>
            <h2 className="text-[15px] font-[650] text-heading">Quantity &amp; target price</h2>
            <p className={`${help} mb-4`}>{product?.tiers.length ? "Published tier pricing is on the right. Enter a target and we negotiate against it." : "Tell us how many you need and the price you are aiming for."}</p>
            <div className="grid grid-cols-1 gap-4 @min-[460px]/workspace:grid-cols-2">
              <div>
                <label htmlFor="qty" className={label}>Quantity ({product?.unit ?? "units"})</label>
                <div className={`mt-1 flex overflow-hidden rounded-control border bg-white ${below ? "border-[#E0263C]" : "border-[#CBD2DC]"}`}>
                  <button type="button" aria-label="Decrease quantity" onClick={() => setQty(qty - step)} className="w-11 shrink-0 bg-[#F1F3F7] text-lg text-[#1F2A44] hover:bg-[#e6e9f0]">−</button>
                  <input
                    id="qty"
                    name="qty"
                    inputMode="numeric"
                    required
                    value={qtyRaw}
                    onChange={(e) => setQtyRaw(e.target.value)}
                    aria-describedby="qtyhelp"
                    className="h-11 w-full min-w-0 border-0 bg-white text-center text-[16px] font-bold text-heading tabular-nums focus:outline-none"
                  />
                  <button type="button" aria-label="Increase quantity" onClick={() => setQty(qty + step)} className="w-11 shrink-0 bg-[#F1F3F7] text-lg text-[#1F2A44] hover:bg-[#e6e9f0]">+</button>
                </div>
                <div id="qtyhelp" className={`mt-1 ${below ? "text-[12px] text-[#B91C1C]" : help}`}>
                  {below ? (
                    <>Raise this to {product!.moq.toLocaleString()} {product!.unit}, or <Link href="/pools" className="font-semibold text-primary">join a group order</Link> instead.</>
                  ) : (
                    <>{product ? `Minimum order ${product.moq.toLocaleString()} ${product.unit}` : "Any quantity"}{cartons ? ` · ${cartons.toLocaleString()} carton${cartons === 1 ? "" : "s"} of ${perCarton}` : ""}</>
                  )}
                </div>
                {product && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {presets.map((n) => (
                      <button key={n} type="button" onClick={() => setQty(n)}
                        className={`h-8 rounded-full border px-3 text-[12px] font-semibold ${qty === n ? "border-primary bg-[#eaf1fc] text-primary" : "border-[#CBD2DC] bg-white text-[#1F2A44] hover:bg-[#F1F3F7]"}`}>
                        {n.toLocaleString()}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label htmlFor="target" className={label}>Your target price (US$ per {product?.unit ?? "unit"})</label>
                <div className="relative mt-1">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-[#6B7280]">US$</span>
                  <input id="target" name="target" value={targetRaw} onChange={(e) => setTargetRaw(e.target.value)} inputMode="decimal"
                    placeholder={fromCents != null ? (fromCents / 100 * 0.9).toFixed(2) : "optional"} className={`${input} pl-11 tabular-nums`} />
                </div>
                <div className={`mt-1 ${help}`}>
                  {hasTarget && unitCents != null
                    ? target * 100 < unitCents
                      ? `${(100 - (target * 100) / unitCents).toFixed(1)}% below the published tier — we negotiate against this.`
                      : "At or above the published tier. You can leave this blank for the best factory price."
                    : "We negotiate against this. Leave blank to receive the best factory price."}
                </div>
              </div>
            </div>
          </section>

          {/* ---------- Customisation ---------- */}
          <section className={card}>
            <h2 className="text-[15px] font-[650] text-heading">Packaging &amp; customisation</h2>
            <p className={`${help} mb-4`}>Logo, colours, retail box, inserts, units per carton. The more detail, the tighter the quote.</p>
            <div className="space-y-4">
              <div>
                <label htmlFor="spec" className={label}>Requirements</label>
                <textarea
                  id="spec"
                  name="spec" defaultValue={draft.spec}
                  rows={4}
                  placeholder="e.g. Matte white body, logo pad-printed on base, gift box with EN/AR insert, 2 pcs per inner box…"
                  className="mt-1 w-full rounded-control border border-[#CBD2DC] bg-white px-3 py-2.5 text-[14px] focus:border-primary"
                />
              </div>
              <div className="grid grid-cols-1 gap-4 @min-[460px]/workspace:grid-cols-2">
                <div>
                  <label className={label} htmlFor="rfq-files">Drawings, photos or specs <span className="font-normal text-[#6B7280]">(optional)</span></label>
                  <div className="relative mt-1 flex min-h-28 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[#b9c3d6] bg-[#f8fafc] px-3 py-4 text-center focus-within:ring-2 focus-within:ring-primary">
                    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-primary"><path d="M11 15V5m0 0L7 9m4-4l4 4M4 15v2a2 2 0 002 2h10a2 2 0 002-2v-2" /></svg>
                    <span aria-hidden="true" className="text-[13px] text-[#1F2A44]"><strong className="text-primary">{fileNote ? "Replace files" : "Choose files"}</strong> or drag here</span>
                    <span aria-hidden="true" className="text-[11px] text-[#6B7280]">Up to 4 files · PDF, JPG, PNG · 2 MB total</span>
                    <input id="rfq-files" type="file" name="files" multiple accept=".pdf,.png,.jpg,.jpeg"
                      aria-describedby="file-help file-note"
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      onChange={event => {
                        const input = event.currentTarget;
                        const selected = Array.from(input.files ?? []);
                        const bytes = selected.reduce((n, f) => n + f.size, 0);
                        const problem = selected.length > 4 || bytes > 2097152 ? "Select up to four files totalling 2 MB or less."
                          : selected.some(f => f.size < 8 || !/\.(pdf|png|jpe?g)$/i.test(f.name)) ? "Choose a non-empty PDF, JPG or PNG." : "";
                        input.setCustomValidity(problem);
                        setFileNote(problem || selected.map(f => f.name).join(" · "));
                      }} />
                  </div>
                  <p className={`${help} mt-1`} id="file-help">Files are sent with the request and excluded from saved drafts.</p>
                  <p id="file-note" role="status" className="break-words text-xs font-medium">{fileNote}</p>
                  {fileNote && <button type="button" className="min-h-10 text-sm underline" onClick={() => {
                    const input = formRef.current?.elements.namedItem("files");
                    if (input instanceof HTMLInputElement) { input.value = ""; input.setCustomValidity(""); }
                    setFileNote("");
                  }}>Clear files</button>}
                </div>
                <div>
                  <label className={label} htmlFor="reference">Product or artwork link <span className="font-normal text-[#6B7280]">(optional)</span></label>
                  <input type="url" name="reference" id="reference" defaultValue={draft.reference}
                    maxLength={1500} placeholder="https://" className={`${input} mt-1`} aria-describedby="reference-help" />
                  <div id="reference-help" className={`${help} mt-1`}>
                    Share a view-only HTTPS link for other formats or larger files.
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ---------- Delivery ---------- */}
          <section className={card}>
            <h2 className="text-[15px] font-[650] text-heading">Where it goes</h2>
            <p className={`${help} mb-4`}>Choose the country, then the port. Each factory quotes its own Incoterm; DDP is your call — duty is paid by our shipping partner inside the shipping price, not charged by Octopus.</p>
            <div className="grid grid-cols-1 gap-4 @min-[460px]/workspace:grid-cols-2">
              <div>
                <label htmlFor="country" className={label}>Country</label>
                <div className="mt-1">
                  <CountryField id="country" name="country" label="Country" required
                    value={country} preferred={countries}
                    onChange={(code) => { setCountry(code); touch(); }} />
                </div>
              </div>
              <div>
                <label htmlFor="city" className={label}>Destination port or city</label>
                <div className="mt-1">
                  <PortField id="city" name="city" defaultValue={draft.city} country={country} history={ports} className={input}
                    onChange={touch}
                    onPick={(p) => { if (p.country !== country) setCountry(p.country); touch(); }} />
                </div>
                <div className={`${help} mt-1`}>Seaports first, then airports and inland terminals. Recent ports appear at the top.</div>
              </div>
              <div>
                <label htmlFor="needed_by" className={label}>Needed by</label>
                <input id="needed_by" name="needed_by" defaultValue={draft.needed_by} type="date" className={`${input} mt-1`} />
              </div>
            </div>
            <fieldset className="mt-4">
              <legend className={label}>Delivery terms</legend>
              <div className="mt-2 grid grid-cols-1 gap-2.5 text-[13px] @min-[460px]/workspace:grid-cols-2">
                <label className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3.5 ${incoterm === "" ? "border-primary bg-[#eaf1fc]" : "border-[#CBD2DC] bg-white"}`}>
                  <input type="radio" name="incoterm" value="" checked={incoterm === ""} onChange={() => setIncoterm("")} className="mt-1" />
                  <span>
                    <span className="block text-[14px] font-semibold text-heading">As the factory quotes</span>
                    <span className="block text-[12px] leading-[18px] text-[#6B7280]">
                      {product?.incoterm ? `This factory lists ${product.incoterm}. ` : ""}You arrange freight, or add Octopus shipping later.
                    </span>
                  </span>
                </label>
                <label className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3.5 ${incoterm === "DDP" ? "border-primary bg-[#eaf1fc]" : "border-[#CBD2DC] bg-white"}`}>
                  <input type="radio" name="incoterm" value="DDP" checked={incoterm === "DDP"} onChange={() => setIncoterm("DDP")} className="mt-1" />
                  <span>
                    <span className="block text-[14px] font-semibold text-heading">DDP, delivered duty paid</span>
                    <span className="block text-[12px] leading-[18px] text-[#6B7280]">We handle freight, duty and last mile. Landed price shown on the quote.</span>
                  </span>
                </label>
              </div>
            </fieldset>
          </section>
        </div>

        {/* ---------- Right rail ---------- */}
        <div className="flex flex-col gap-4 lg:sticky lg:top-4 lg:self-start">
          {product && product.tiers.length > 0 && (
            <section className={`${card} p-0`}>
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <h2 className="text-[14px] font-[650] text-heading">Published price tiers</h2>
                {product.incoterm && <span className={`${chip} bg-[#ecfdf3] text-[#15803d]`}>{product.incoterm} China</span>}
              </div>
              <div className="grid grid-cols-[1.2fr_1fr_1fr] px-4 py-2 text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">
                <span>Quantity</span><span>Unit</span><span className="text-right">Total</span>
              </div>
              {product.tiers.map((t, i) => {
                const next = product.tiers[i + 1];
                const on = qty >= t.min_qty && (!next || qty < next.min_qty);
                return (
                  <div key={t.min_qty} className={`grid grid-cols-[1.2fr_1fr_1fr] items-center border-t border-[#edf0f5] px-4 py-2.5 text-[13px] tabular-nums ${on ? "bg-[#eaf1fc]" : ""}`}>
                    <span className="font-semibold text-heading">{t.min_qty.toLocaleString()}{next ? ` – ${(next.min_qty - 1).toLocaleString()}` : "+"}</span>
                    <span className="font-bold text-heading">{usd(t.cents)}</span>
                    <span className="text-right text-[#6B7280]">{usd(t.cents * t.min_qty)}</span>
                  </div>
                );
              })}
              <p className={`${help} border-t border-[#edf0f5] px-4 py-3`}>
                {product.tiers.length === 1 ? "Only one tier is published. Larger quantities are quoted; set a target below the tier to negotiate." : "Larger quantities than the top tier are quoted individually."}
              </p>
            </section>
          )}

          <section className="rounded-card border border-navy bg-navy p-5 text-white">
            <h2 className="mb-3 text-[14px] font-[650]">Indicative total</h2>
            <div className="space-y-2 text-[13px]">
              <Row k={`Goods${qty ? ` · ${qty.toLocaleString()} ${product?.unit ?? "units"}${unitCents != null ? ` × ${usd(unitCents)}` : ""}` : ""}`} v={goods != null ? usd(goods) : "on quote"} strong />
              {hasTarget && qty > 0 && <Row k="At your target" v={usd(Math.round(target * 100 * qty))} accent />}
              <Row k="Freight" v="quoted" muted />
              <Row k="Duty" v={incoterm === "DDP" ? "on DDP quote" : "not included"} muted />
              <div className="my-1 border-t border-white/20" />
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">30% to lock the order</span>
                <span className="text-[20px] font-extrabold tabular-nums">{goods != null ? usd(Math.round(goods * 0.3)) : "—"}</span>
              </div>
              <Row k="70% before shipment" v={goods != null ? usd(goods - Math.round(goods * 0.3)) : "—"} />
            </div>
            <button type="submit" disabled={pending || saving}
              className="mt-4 h-11 w-full rounded-button bg-white text-[14px] font-bold text-navy hover:bg-[#eaf1fc] disabled:opacity-60">
              {pending ? "Sending…" : "Send request for quote"}
            </button>
            <p className="mt-2.5 text-[12px] leading-[18px] text-white/75">Goods only, at the published tier price. Your quote confirms the final price. Nothing is charged until you accept a quote.</p>
          </section>

          <section className={card}>
            <h2 className="mb-3 text-[14px] font-[650] text-heading">What happens next</h2>
            <ol className="space-y-3 text-[13px] leading-5 text-[#374151]">
              {[
                <><strong>Within 48 hours</strong> Octopus quotes up to three verified factories against your target.</>,
                <>You get <strong>one quote</strong> to accept or decline, with a validity date.</>,
                <>On acceptance we issue a PI. <strong>30%</strong> from your wallet locks the order.</>,
                <><strong>70%</strong> falls due after QC passes, before the bill of lading.</>,
              ].map((text, i) => (
                <li key={i} className="flex gap-3">
                  <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-navy text-[12px] font-bold text-white">{i + 1}</span>
                  <span>{text}</span>
                </li>
              ))}
            </ol>
          </section>

          {product && (
            <section className={`${card} flex items-center gap-3 p-4`}>
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#eaf1fc] text-primary">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v9" /></svg>
              </span>
              <span className="text-[13px] leading-5">
                <strong className="text-heading">Need a sample first?</strong><br />
                <Link href={`/support/new?sample=${encodeURIComponent(product.id)}&item=${encodeURIComponent(product.title.slice(0, 95))}`} className="font-semibold text-primary">Buy a sample</Link> · <Link href="/octo" className="font-semibold text-primary">Ask Octo</Link>
              </span>
            </section>
          )}
        </div>
      </div>
    </form>
  );
}

function SpecRow({ name, value }: { name: string; value: string }) {
  return (
    <>
      <dt className="text-[#6B7280]">{name}</dt>
      <dd className="m-0 font-semibold text-heading [overflow-wrap:anywhere]">{value}</dd>
    </>
  );
}

function Row({ k, v, strong, muted, accent }: { k: string; v: string; strong?: boolean; muted?: boolean; accent?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-white/75">{k}</span>
      <span className={`tabular-nums ${strong ? "font-bold" : ""} ${muted ? "text-white/75" : ""} ${accent ? "font-bold text-[#86efac]" : ""}`}>{v}</span>
    </div>
  );
}
