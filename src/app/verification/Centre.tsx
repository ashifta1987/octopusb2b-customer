"use client";

import { CountryPicker } from "@/components/country";
import { useEffect, useRef, useState } from "react";
import { documentsFor, expiryError, statusLabels } from "./requirements";
import { callingPrefix, internationalPhone, localInput } from "./phone";
import { PostalAddress } from "./PostalAddress";
import { countries, countryCode, countryName } from "./countries";
import { createClient } from "@/lib/supabase/client";

type Details = Record<string, string>;
type Snapshot = {
  locked_kind?: string; status: string; owner: boolean; editable: boolean; submitted?: string;
  message?: string; valid_until?: string;
  history?: {type:string; date:string; expires:string|null; permanent:boolean; version:number}[];
  revision: string | null; details: Details | null;
};
const businessGroups = [
  { company: "Registered business name", registration: "Business registration number", country: "Country", tax_type: "Tax registration", tax_number: "GST or VAT registration number", state: "State / Region", postal: "ZIP / Postal code", city: "City / Locality", address: "Street address" },
  { contact: "Authorised representative", phone: "Phone number", email: "Email" },
] as const;

const primary = "rounded-md bg-blue-700 px-4 py-2 font-medium text-white disabled:opacity-50";
const secondary = "rounded-md border border-slate-300 bg-white px-3 py-2 text-blue-800 disabled:opacity-50";

async function format(file: Blob) {
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const starts = (...prefix: number[]) => prefix.every((b,i) => bytes[i] === b);
  if (file.type === "application/pdf" && starts(37,80,68,70,45)) return "pdf";
  if (file.type === "image/jpeg" && starts(255,216,255)) return "jpg";
  if (file.type === "image/png" && starts(137,80,78,71,13,10,26,10)) return "png";
  throw new Error("Choose a valid PDF, JPEG or PNG.");
}

export default function Centre({ org, user }: { org: string; user: string }) {
  const [client] = useState(() => createClient());
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [fields, setFields] = useState<Details>({});
  const personal = fields.kind === "personal";
  const groups = personal ? [{ full_name: "Full name", country: "Country", state: "State / Region", postal: "ZIP / Postal code", city: "City / Locality", address: "Street address" }] : businessGroups;
  const steps = personal ? ["Personal", "Review"] : ["Business", "Representative", "Documents", "Review"];
  const documents = documentsFor(fields.country, fields.tax_type);
  const today = new Date().toISOString().slice(0,10);
  const prefix = callingPrefix(fields.country ?? "");
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [consent, setConsent] = useState(false);
  const [preview, setPreview] = useState("");
  const revision = useRef<string | null>(null);
  const pending = useRef(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const current = useRef<Details>({});
  const dirty = useRef(false);

  // Mother RPC is deployed separately from the generated schema snapshot.
  async function request(action: string, details?: Details) {
    const api = client as unknown as { rpc(name: string, args: object): Promise<{ data: Snapshot; error: { message: string } | null }> };
    const { data, error } = await api.rpc("customer_verification", {
      p_org: org, p_action: action, p_revision: revision.current,
      p_details: details ?? null, p_declare: action === "submit" && consent,
    });
    if (error?.message === "INVALID_TAX") throw new Error("Check the GST or VAT number and registration country.");
    if (error?.message === "INCOMPLETE") throw new Error("Complete all required fields before submitting.");
    if (error?.message === "DOCUMENT_EXPIRED") throw new Error("Replace expired files and check the expiry dates.");
    if (error?.message === "INVALID_DOCUMENT") throw new Error("Upload a valid PDF, JPEG or PNG for each document.");
    if (error?.message === "LOCKED") throw new Error("Verification changed. Reload to see its current status.");
    if (error || !data) throw new Error(error?.message === "STALE_DRAFT"
      ? "This draft changed elsewhere. Reload before continuing."
      : "Could not complete this step. Check your connection and reload to confirm the latest status.");
    return data;
  }

  useEffect(() => {
    let live = true;
    request("read").then(data => {
      if (!live) return;
      revision.current = data.revision;
      current.current = Object.fromEntries(Object.entries(data.details ?? {}).filter(([,v]) => typeof v === "string"));
      current.current.country = countryCode(current.current.country);
      const kind = data.locked_kind || current.current.kind || (data.revision ? "business" : "");
      if (kind === "business" && !current.current.tax_type) {
        current.current.tax_type = current.current.country === "IN" ? "GST" : current.current.country === "AE" ? "VAT" : "";
      }
      if (kind === "personal") {
        delete current.current.company;
        delete current.current.registration;
      }
      current.current.kind = kind;
      setFields(current.current);
      setSnapshot(data);
      if (data.revision) setSaved("Saved draft restored");
    }).catch(() => { if (live) setError("Verification is unavailable. Reload or contact support."); });
    function warn(e: BeforeUnloadEvent) {
      if (dirty.current) { e.preventDefault(); e.returnValue = true; }
    }
    window.addEventListener("beforeunload", warn);
    return () => { live = false; window.removeEventListener("beforeunload", warn); };
    // Read once for the signed-in company. Writes use the current revision.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org, user, client]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function flush() {
    clearTimeout(timer.current);
    const job = pending.current.then(async () => {
      if (!dirty.current) return;
      const payload = current.current;
      const data = await request("save", payload);
      revision.current = data.revision;
      if (payload === current.current) {
        dirty.current = false;
        setSaved("Draft saved");
        setError("");
      }
    });
    pending.current = job.catch((e: Error) => { setSaved("Unsaved changes"); setError(e.message); });
    return job;
  }
  function change(key: string, value: string) {
    update({ [key]: value });
  }
  function update(changes: Details, replace = false) {
    current.current = replace ? changes : { ...current.current, ...changes };
    setFields(current.current);
    setConsent(false);
    dirty.current = true;
    setSaved("Saving…");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flush(); }, 650);
  }
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await work(); } catch (e) {
      setError(e instanceof Error ? e.message : "Please retry.");
    } finally { setBusy(false); }
  }
  async function upload(key: string, file: File) {
    if (file.size > 2097152) throw new Error("Maximum file size is 2 MB.");
    const ext = await format(file);
    const path = [org, "drafts", user, key + "-" + crypto.randomUUID() + "." + ext].join("/");
    const result = await client.storage.from("kyc").upload(path, file, { contentType: file.type });
    if (result.error) throw new Error("Upload failed. Check your connection and retry.");
    update({ [key]: path, [key + "_expiry"]: "" });
    await flush();
  }
  async function view(path: string) {
    const { data, error } = await client.storage.from("kyc").download(path);
    if (error || !data) throw new Error("Cannot open the file. Try uploading it again.");
    await format(data);
    setPreview(URL.createObjectURL(data));
  }
  if (!snapshot) return <p role="status">{error || "Loading verification…"}</p>;
  return <div className="space-y-4">
    <section className="rounded-lg border border-blue-200 bg-blue-50 p-4">
      <h2 className="font-semibold text-blue-950">{statusLabels[snapshot.status === "not_started" && saved === "Draft saved" ? "draft" : snapshot.status] ?? "Check with support"}</h2>
      {snapshot.submitted && <p>Last submitted {new Date(snapshot.submitted).toLocaleString()}</p>}
      {snapshot.message && <p className="mt-2 whitespace-pre-wrap">{snapshot.message}</p>}
      {snapshot.valid_until && <p>Document validity through {snapshot.valid_until} (UTC)</p>}
      {snapshot.status === "suspended" && <p>Business actions are paused. Contact support for a review.</p>}
      {snapshot.status === "verified" && !snapshot.editable && <p>This approval applies to every linked channel for this account. Your role and service permissions still apply.</p>}
      {snapshot.editable && snapshot.status === "verified" && <p className="mt-2 font-medium">Renewal is open. Saving a draft keeps current access. Submitting a renewal pauses business actions until approval.</p>}
      {!snapshot.owner && <p>Your account owner manages verification.</p>}
      {snapshot.editable && snapshot.submitted && <p>Review your details and submit again.</p>}
    </section>
    {snapshot.owner && !!snapshot.history?.length && <details className="rounded-lg border border-slate-200 bg-white p-4">
      <summary className="cursor-pointer font-semibold">Submitted document history</summary>
      <ul className="mt-2 divide-y divide-slate-200">{snapshot.history.map(item =>
        <li className="py-2" key={item.type+item.version}>
          {documentsFor("")[item.type]?.split(" (")[0] ?? "Document"} · Version {item.version}
          <p className="text-xs text-slate-600">Submitted {new Date(item.date).toLocaleDateString()} · {item.expires ? "Expires "+item.expires : item.permanent ? "No expiry" : "Expiry not recorded"}</p>
        </li>)}</ul>
    </details>}
    {snapshot.editable && <form className="rounded-lg border border-slate-200 bg-white shadow-sm" onSubmit={e => {
      e.preventDefault();
      if (busy) return;
      void run(async () => {
        if (!fields.kind) throw new Error("Choose Personal or Business.");
        if (!personal && step === 0 && !/^(?=.*[0-9])[A-Za-z0-9][A-Za-z0-9 ./-]{0,62}[A-Za-z0-9]$/.test(fields.tax_number?.trim() || "")) throw new Error("Enter a valid GST or VAT registration number.");
        if (step === 1) {
          const phone = internationalPhone(fields.country, fields.phone ?? "");
          if (!phone) throw new Error(prefix
            ? "Enter a valid phone number for " + countryName(fields.country) + " (" + prefix + ")."
            : "Enter a complete international phone number starting with +.");
          if (phone !== fields.phone) change("phone", phone);
        }
        if (step === 0 && !revision.current && !dirty.current) update({});
        await flush();
        if (!personal && step >= 2) {
          const issue = expiryError(current.current, today);
          if (issue) throw new Error(issue);
        }
        if (step < 3) { setStep(personal ? 3 : step + 1); return; }
        if (!consent) throw new Error("Please confirm the declaration.");
        await request("submit");
        window.location.reload();
      });
    }}>
      {step === 0 && !snapshot.locked_kind && <fieldset disabled={busy} className="p-5 pb-2">
        <legend className="float-left mb-3 w-full font-semibold text-[#171c49]">Who are you verifying?</legend>
        <div className="clear-both grid gap-3 sm:grid-cols-2">
          {["personal","business"].map(kind => <label key={kind} className={"flex cursor-pointer items-start gap-3 rounded-lg border p-4 " + (fields.kind === kind ? "border-blue-700 bg-blue-50" : "border-slate-300")}>
            <input className="mt-1 accent-blue-700" type="radio" name="kind" required checked={fields.kind === kind}
              onChange={() => {
                if (fields.kind && !window.confirm("Switch verification type? This replaces your draft and removes its file links.")) return;
                const {country="",state="",postal="",city="",address=""} = fields;
                update({kind,country,state,postal,city,address,...(kind === "business" ? {
                  company: fields.company || "", registration: fields.registration || "", tax_type: country === "IN" ? "GST" : country === "AE" ? "VAT" : ""
                } : {})}, true);
              }} />
            <span><strong className="block text-[#171c49]">{kind === "personal" ? "Personal" : "Business"}</strong>
              <span className="text-sm text-slate-600">{kind === "personal" ? "Full name and home address only" : "Business details and GST or VAT registration"}</span></span>
          </label>)}
        </div>
      </fieldset>}
      {fields.kind && <ol className={"grid grid-cols-2 gap-1 border-b border-slate-200 p-3 " + (personal ? "" : "sm:grid-cols-4")}>
        {steps.map((name,i) => <li key={name} aria-current={i === (personal && step === 3 ? 1 : step) ? "step" : undefined}
          className={"rounded px-3 py-2 font-medium " + (i === (personal && step === 3 ? 1 : step) ? "bg-blue-700 text-white" : "text-slate-600")}>{i+1}. {name}</li>)}
      </ol>}
      <fieldset disabled={busy} className="space-y-4 p-5">
        {fields.kind && step < 2 && Object.entries(groups[step]).map(([key,label]) =>
          key === "state" ? <PostalAddress key={fields.country || "region"} fields={fields} update={update} /> :
          key === "city" || key === "postal" ? null : <label key={key} className="block font-medium">{label}
          {key === "country" ? (
            <span className="mt-1 block">
              <CountryPicker required label={label} countries={countries} value={fields.country ?? ""}
                onChange={country => update({country, state:"", postal:"", city:"", ...(!personal ? { phone:"", tax_type:country === "IN" ? "GST" : country === "AE" ? "VAT" : "", tax_number:"", tax_registration:"", tax_registration_expiry:"" } : {})})}/>
            </span>
          ) : key === "tax_type" ? (
            <select required className="mt-1 block w-full rounded-md border border-slate-300 bg-white p-3" value={fields.tax_type || ""}
              onChange={e=>update({tax_type:e.target.value,tax_number:"",tax_registration:"",tax_registration_expiry:""})}>
              <option value="">Select tax registration</option>
              {fields.country !== "AE" && <option value="GST">GST</option>}
              {fields.country !== "IN" && <option value="VAT">VAT</option>}
            </select>
          ) : key === "phone" ? (
            <>
              <span className="mt-1 flex overflow-hidden rounded-md border border-slate-300 bg-white focus-within:ring-2 focus-within:ring-blue-600">
                {prefix && <span aria-hidden="true" className="flex items-center border-r border-slate-300 bg-slate-50 px-3 font-semibold text-blue-950">{prefix}</span>}
                <input required type="tel" inputMode="tel" autoComplete={prefix ? "tel-national" : "tel"}
                  maxLength={30} aria-label="Phone number" aria-describedby="representative-phone-help"
                  className="min-w-0 flex-1 p-2 font-normal outline-none"
                  placeholder={prefix ? "Local phone number" : "International number with +"}
                  value={localInput(fields.country, fields.phone ?? "")}
                  onChange={e => change("phone", localInput(fields.country, e.target.value))} />
              </span>
              <span id="representative-phone-help" className="mt-1 block text-xs font-normal text-slate-600">
                {prefix ? countryName(fields.country) + " (" + prefix + ") · Enter the number without the country code." :
                  "This territory has no standard calling code. Include the full international prefix."}
              </span>
            </>
          ) : (
          <input required maxLength={500}
            type={key === "email" ? "email" : "text"}
            pattern={".*\\S.*"}
            className="mt-1 block w-full rounded-md border border-slate-300 p-2 font-normal"
            value={fields[key] ?? ""} onChange={e => change(key, e.target.value)} />
          )}
        </label>)}
        {step === 2 && <p>Upload the documents for {countryName(fields.country)} as PDF, JPEG or PNG up to 2 MB each.</p>}
        {step === 3 && <dl className="space-y-2">{groups.flatMap(group => Object.entries(group).map(([key,label]) =>
          <div className="grid grid-cols-2 gap-2" key={key}><dt className="text-slate-500">{label}</dt><dd className="break-words">{key === "country" ? countryName(fields.country) : fields[key] || "—"}</dd></div>))}</dl>}
        {!personal && step >= 2 && Object.entries(documents).map(([key,label]) => (
          <div key={key} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <div className="min-w-0">
              <p className="font-medium text-slate-900">{label}</p>
              <p className="mt-1 text-xs text-slate-600" role="status">
                {fields[key] ? "Uploaded · " + fields[key].split(".").pop()?.toUpperCase()
                  : key === "authorised_id" ? "No file selected" : "Required"}
              </p>
              {fields[key] && (step === 2 ? <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                <label>Expiry date
                  <input className="ml-2 rounded border border-slate-300 p-2" type="date" min={today}
                    disabled={fields[key+"_expiry"] === "none"} required={fields[key+"_expiry"] !== "none"}
                    aria-label={label+" expiry date"} value={fields[key+"_expiry"] === "none" ? "" : fields[key+"_expiry"] ?? ""}
                    onChange={e=>change(key+"_expiry",e.target.value)} />
                </label>
                <label><input type="checkbox" checked={fields[key+"_expiry"] === "none"} onChange={e=>change(key+"_expiry",e.target.checked ? "none" : "")} /> No expiry printed</label>
              </div> : <p className="text-sm">{fields[key+"_expiry"] === "none" ? "No expiry" : "Expires "+fields[key+"_expiry"]}</p>)}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {key === "authorised_id" && fields[key] && step === 2 && <button type="button" className={secondary} onClick={()=>update({[key]:"",[key+"_expiry"]:""})}>Remove</button>}
              {fields[key] && <button type="button" className={secondary} onClick={() => void run(() => view(fields[key]))}>Preview</button>}
              {step === 2 && (
                <label className="relative inline-flex min-h-11 cursor-pointer items-center gap-2 overflow-hidden rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-800 focus-within:ring-2 focus-within:ring-blue-500 focus-within:ring-offset-2 has-disabled:opacity-50">
                  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
                  </svg>
                  {fields[key] ? "Replace file" : "Choose file"}
                  <input className="absolute inset-0 h-full w-full cursor-pointer opacity-0 file:cursor-pointer" type="file"
                    aria-label={(fields[key] ? "Replace file for " : "Choose file for ") + label}
                    accept="application/pdf,image/jpeg,image/png" required={!fields[key] && key !== "authorised_id"}
                    onChange={e => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) void run(() => upload(key,file));
                    }} />
                </label>
              )}
            </div>
          </div>
        ))}
        {step === 3 && <label className="flex items-start gap-2 rounded bg-slate-50 p-3">
          <input type="checkbox" required checked={consent} onChange={e => setConsent(e.target.checked)} />
          {personal ? "I confirm that my name and address are accurate." : "I am authorised to represent this business and confirm that these details and documents are accurate."}
        </label>}
      </fieldset>
      {error && <p role="alert" className="px-5 pb-3 text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 p-4">
        <span role="status" className="mr-auto text-slate-600">{busy ? "Working…" : saved}</span>
        {step > 0 && <button type="button" className={secondary} disabled={busy} onClick={() => { setStep(personal ? 0 : step-1); setConsent(false); }}>Back</button>}
        <button type="button" className={secondary} disabled={!fields.kind || busy} onClick={() => void run(flush)}>Save draft</button>
        <button className={primary} disabled={!fields.kind || busy || (step === 3 && !consent)}>{step === 3 ? "Submit for manual review" : "Continue"}</button>
      </div>
    </form>}
    {preview && <dialog open aria-label="Document preview" className="fixed inset-0 z-50 m-auto w-11/12 max-w-3xl rounded-lg border bg-white p-4 shadow-xl">
      <button type="button" className={secondary} onClick={() => setPreview("")}>Close preview</button>
      <iframe title="Document" className="mt-2 h-[65vh] w-full" src={preview} />
    </dialog>}
  </div>;
}
