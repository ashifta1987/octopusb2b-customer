"use client";

import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { field, hint, lbl } from "@/components/forms";
import { startBrandJob, type ArtworkRoute } from "./actions";

const LOGO_BUCKET = "brand-logos";
const MAX_BYTES = 20 * 1024 * 1024;

function safeName(name: string) {
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) : "bin";
  const base = (dot > 0 ? name.slice(0, dot) : name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "logo";
  return `${base}.${ext}`;
}

export function BrandForm({ orgId, product }: { orgId: string; product: { id: string; title: string } | null }) {
  const [brand, setBrand] = useState("");
  const [link, setLink] = useState("");
  const [route, setRoute] = useState<ArtworkRoute>("send_ready");
  const [neededBy, setNeededBy] = useState("");
  const [logos, setLogos] = useState<{ path: string; name: string }[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [uploading, startUpload] = useTransition();
  const [sending, startSend] = useTransition();

  function upload(files: FileList | null) {
    if (!files?.length) return;
    setMsg(null);
    startUpload(async () => {
      const supabase = createClient();
      for (const f of Array.from(files)) {
        if (f.size > MAX_BYTES) {
          setMsg({ ok: false, text: `${f.name} is over 20 MB.` });
          continue;
        }
        // Every path starts with the org id (BRIEF §3b, BAD_LOGO_PATH otherwise).
        const path = `${orgId}/${crypto.randomUUID().slice(0, 8)}-${safeName(f.name)}`;
        const up = await supabase.storage.from(LOGO_BUCKET).upload(path, f, { contentType: f.type || undefined, upsert: false });
        if (up.error) setMsg({ ok: false, text: `${f.name} could not be uploaded.` });
        else setLogos((l) => [...l, { path, name: f.name }]);
      }
    });
  }

  function remove(path: string) {
    startUpload(async () => {
      await createClient().storage.from(LOGO_BUCKET).remove([path]);
      setLogos((l) => l.filter((x) => x.path !== path));
    });
  }

  function send() {
    setMsg(null);
    startSend(async () => {
      const res = await startBrandJob({
        productId: product?.id ?? "",
        productLink: link,
        brandName: brand,
        artworkRoute: route,
        logoPaths: logos.map((l) => l.path),
        neededBy,
      });
      setMsg({ ok: res.ok, text: res.message });
      if (res.ok) {
        setLogos([]);
        setBrand("");
      }
    });
  }

  return (
    <div className="space-y-4">
      <h2 className="text-[14px] font-[650] text-heading">What we are branding</h2>
      {product ? (
        <div className="rounded-control border border-line bg-[#FAFBFC] px-3 py-2 text-[13px] text-heading">{product.title}</div>
      ) : (
        <label className={lbl}>
          Product link
          <span className={`block font-normal ${hint}`}>A catalogue product page or any product page, starting https://</span>
          <input value={link} onChange={(e) => setLink(e.target.value)} type="url" className={`${field} mt-1`} />
        </label>
      )}
      <div className="grid grid-cols-2 gap-3">
        <label className={lbl}>
          Brand name
          <span className={`block font-normal ${hint}`}>Up to 120 characters</span>
          <input value={brand} onChange={(e) => setBrand(e.target.value)} maxLength={120} className={`${field} mt-1`} />
        </label>
        <label className={lbl}>
          Needed by (optional)
          <span className={`block font-normal ${hint}`}>Not in the past</span>
          <input value={neededBy} onChange={(e) => setNeededBy(e.target.value)} type="date" className={`${field} mt-1`} />
        </label>
      </div>

      <fieldset>
        <legend className={lbl}>Artwork</legend>
        <div className="mt-1 space-y-1.5 text-[13px]">
          {(
            [
              ["send_ready", "I will send print-ready artwork", "Vector at 1:1 with 3mm bleed, fonts outlined."],
              ["design_for_me", "Design it for me", "Send what you have; our studio draws it and sends a proof."],
              ["logo_only", "Logo only", "Just the logo, placed by the factory to our standard layout."],
            ] as [ArtworkRoute, string, string][]
          ).map(([v, t, sub]) => (
            <label key={v} className="flex items-start gap-2">
              <input type="radio" name="route" checked={route === v} onChange={() => setRoute(v)} className="mt-1" />
              <span>
                <span className="font-semibold text-heading">{t}</span>
                <span className="block text-[12px] text-[#6B7280]">{sub}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <span className={lbl}>Logo files</span>
        <span className={`block ${hint}`}>AI, PDF, SVG, PNG or JPG, up to 20 MB each. Saved privately to your company.</span>
        <input type="file" multiple onChange={(e) => upload(e.target.files)} className="mt-1 text-[12px]" aria-label="Logo files" />
        {uploading && <p className="text-[11px] text-[#6B7280]">Uploading…</p>}
        {logos.length > 0 && (
          <ul className="mt-2 space-y-1 text-[12px]">
            {logos.map((l) => (
              <li key={l.path} className="flex items-center gap-2">
                <span className="text-heading">{l.name}</span>
                <button type="button" onClick={() => remove(l.path)} className="text-[#E0263C]">
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <button
        type="button"
        onClick={send}
        disabled={sending || uploading}
        className="inline-flex h-9 items-center rounded-button bg-primary px-[13px] text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
      >
        {sending ? "Sending…" : "Send to the factory"}
      </button>
      {msg && <p role="status" className={`text-[12px] ${msg.ok ? "text-[#166534]" : "text-[#854D0E]"}`}>{msg.text}</p>}
      <p className="text-[12px] text-[#6B7280]">
        Where the brand goes (housing, box, manual, barcode, carton marks) and the run quantity are agreed with your project
        team on the brand quote.
      </p>
    </div>
  );
}
