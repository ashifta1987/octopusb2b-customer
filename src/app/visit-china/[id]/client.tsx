"use client";

import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  PASSPORT_BUCKET,
  PASSPORT_MAX_BYTES,
  PASSPORT_TYPES,
  passportPath,
} from "@/lib/passport-storage";
import { passportLink, registerPassport } from "./actions";

const btn =
  "inline-flex h-8 items-center rounded-button border border-[#CBD2DC] bg-white px-2.5 text-[12px] font-semibold text-[#374151] hover:bg-[#F8F9FB] disabled:opacity-60";

/**
 * Upload one passport copy straight to the private bucket from the browser
 * (the user's own session, so storage RLS applies), then register it.
 * If registering fails the uploaded object is removed again.
 * The path is never logged or shown.
 */
export function PassportUpload({ projectId, tripId, position }: { projectId: string; tripId: string; position: number }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  if (!open) {
    return (
      <button type="button" className={btn} onClick={() => setOpen(true)}>
        Upload
      </button>
    );
  }

  function submit() {
    setMsg(null);
    if (!name.trim()) return setMsg({ ok: false, text: "Add the full name, as printed in the passport." });
    if (!file) return setMsg({ ok: false, text: "Choose the passport copy." });
    if (!PASSPORT_TYPES[file.type]) return setMsg({ ok: false, text: "Use a JPG, PNG or PDF." });
    if (file.size > PASSPORT_MAX_BYTES) return setMsg({ ok: false, text: "The file is over 10 MB." });

    start(async () => {
      const supabase = createClient();
      const id = crypto.randomUUID();
      const path = passportPath(projectId, tripId, id, file.type);
      const up = await supabase.storage.from(PASSPORT_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      if (up.error) {
        setMsg({ ok: false, text: "The upload was refused. Nothing was stored — try again, or send it through Support." });
        return;
      }
      const res = await registerPassport({ id, tripId, fullName: name, path, position });
      if (!res.ok) {
        await supabase.storage.from(PASSPORT_BUCKET).remove([path]);
        setMsg({ ok: false, text: res.message });
        return;
      }
      setMsg({ ok: true, text: res.message });
      setFile(null);
      setOpen(false);
    });
  }

  return (
    <div className="flex flex-col gap-1.5">
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Full name, as in the passport"
        aria-label="Traveller full name"
        className="h-8 w-56 rounded-control border border-[#CBD2DC] bg-white px-2 text-[12px]"
      />
      <input
        type="file"
        accept={Object.keys(PASSPORT_TYPES).join(",")}
        aria-label="Passport copy"
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        className="text-[12px]"
      />
      <div className="flex gap-2">
        <button type="button" className={btn} disabled={pending} onClick={submit}>
          {pending ? "Uploading…" : "Save passport"}
        </button>
        <button type="button" className="text-[12px] text-[#6B7280]" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
      {msg && <p role="status" className={`text-[11px] ${msg.ok ? "text-[#166534]" : "text-[#854D0E]"}`}>{msg.text}</p>}
    </div>
  );
}

/** Opens a 60-second signed URL in a new tab. Never rendered as an image here. */
export function PassportView({ travellerId }: { travellerId: string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        className={btn}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setErr(null);
            // Open the tab inside the click (pop-up blockers), cut its link back to
            // this page, then point it at the short-lived URL.
            const tab = window.open("", "_blank");
            if (tab) tab.opener = null;
            const res = await passportLink(travellerId);
            if (!res.ok) {
              tab?.close();
              setErr(res.message);
              return;
            }
            if (tab) tab.location.href = res.url;
            else window.location.assign(res.url);
          })
        }
      >
        {pending ? "Opening…" : "View"}
      </button>
      {err && <span className="text-[11px] text-[#854D0E]">{err}</span>}
    </span>
  );
}
