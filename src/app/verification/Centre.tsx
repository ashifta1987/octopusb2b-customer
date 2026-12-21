"use client";

import { CountryPicker } from "@/components/country";
import { useEffect, useRef, useState } from "react";
import { accountTypeOf, accountTypes, documentsFor, expiryError, requiredDocuments, statusLabels } from "./requirements";
import { callingPrefix, internationalPhone, localInput } from "./phone";
import { PostalAddress } from "./PostalAddress";
import { countries, countryCode, countryName } from "./countries";
import { createClient } from "@/lib/supabase/client";

type Details = Record<string, string>;
type Snapshot = {
  delivery_only?: boolean; delivery_saved?: boolean; status: string; owner: boolean; editable: boolean; submitted?: string;
  message?: string; valid_until?: string;
  history?: {type:string; date:string; expires:string|null; permanent:boolean; version:number}[];
  revision: string | null; details: Details | null;
};
/** Field labels per step; a personal account has no registration number and the "representative" is the person. */
function groupsFor(kind: "company" | "individual") {
  return kind === "individual" ? [
    { company: "Full name", country: "Country", state: "State / Region", postal: "ZIP / Postal code", city: "City / Locality", address: "Street address", phone: "Phone number" },
  ] as const : [
    { company: "Registered business name", registration: "Registration number", country: "Country", state: "State / Region", postal: "ZIP / Postal code", city: "City / Locality", address: "Street address" },
    { contact: "Authorised representative", phone: "Phone number", email: "Email" },
  ] as const;
}
const stepsFor = (kind: "company" | "individual") => kind === "individual" ? ["Personal details"] : ["Business", "Representative", "Documents", "Review"];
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

export default function Centre({ org, user, email, sample }: { sample?: string | null; org: string; user: string; email: string }) {
  const [client] = useState(() => createClient());
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [fields, setFields] = useState<Details>({});
  const kind = accountTypeOf(fields.account_type);
  const personal = kind === "individual";
  const groups = groupsFor(kind);
  const steps = stepsFor(kind);
  const required = requiredDocuments(kind);
  const documents = documentsFor(fields.country, kind);
  const today = new Date().toISOString().slice(0,10);
  const prefix = callingPrefix(fields.country ?? "");
  const [step, setStep] = useState(0);
  const finalStep = personal || step === 3;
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
    if (error?.message === "DELIVERY_NOT_AVAILABLE") throw new Error("Use business verification for a shared or previously reviewed account.");
    if (error?.message === "EMAIL_CONFIRMATION_REQUIRED") throw new Error("Confirm your account email before submitting.");
    if (error?.message === "INCOMPLETE_ADDRESS") throw new Error("Check your full name, street address, region and postal code.");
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
      if (!data.revision && current.current.company === email.split("@")[0] && data.status === "not_started") current.current.company = "";
      if (!data.revision && data.status === "not_started" && !data.delivery_saved && !data.submitted && !current.current.registration) {
        current.current = { account_type:"individual", country: current.current.country || "" };
      }
      if (sample && !current.current.country) current.current.country = countryCode(new URL(sample, window.location.origin).searchParams.get("country") ?? "");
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
  }, [org, user, client, email, sample]);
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
  function update(changes: Details) {
    current.current = { ...current.current, ...changes };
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
    {personal && snapshot.editable && (!snapshot.submitted || snapshot.delivery_only) ? (snapshot.delivery_saved && !snapshot.revision && !saved && <p role="status" className="font-medium text-green-800">Delivery details saved. We’ll fill them in at checkout.</p>) : <section className="rounded-lg border border-blue-200 bg-blue-50 p-4">
      <h2 className="font-semibold text-blue-950">{statusLabels[snapshot.status === "not_started" && saved === "Draft saved" ? "draft" : snapshot.status] ?? "Check with support"}</h2>
      {snapshot.submitted && <p>Last submitted {new Date(snapshot.submitted).toLocaleString()}</p>}
      {snapshot.message && <p className="mt-2 whitespace-pre-wrap">{snapshot.message}</p>}
      {snapshot.valid_until && <p>Document validity through {snapshot.valid_until} (UTC)</p>}
      {snapshot.status === "suspended" && <p>Business actions are paused. Contact support for a review.</p>}
      {snapshot.status === "verified" && !snapshot.editable && <p>This approval applies to every linked channel for this account. Your role and service permissions still apply.</p>}
      {snapshot.editable && snapshot.status === "verified" && <p className="mt-2 font-medium">Renewal is open. Saving a draft keeps current access. Submitting a renewal pauses business actions until approval.</p>}
      {!snapshot.owner && <p>Your account owner manages verification.</p>}
      {snapshot.editable && snapshot.submitted && <p>Check your details and submit again for review.</p>}
    </section>}
    {snapshot.owner && !!snapshot.history?.length && <details className="rounded-lg border border-slate-200 bg-white p-4">
      <summary className="cursor-pointer font-semibold">Submitted document history</summary>
      <ul className="mt-2 divide-y divide-slate-200">{snapshot.history.map(item =>
        <li className="py-2" key={item.type+item.version}>
          {(documentsFor("")[item.type] ?? documentsFor("", "individual")[item.type])?.split(" (")[0] ?? "Document"} · Version {item.version}
          <p className="text-xs text-slate-600">Submitted {new Date(item.date).toLocaleDateString()} · {item.expires ? "Expires "+item.expires : item.permanent ? "No expiry" : "Expiry not recorded"}</p>
        </li>)}</ul>
    </details>}
    {snapshot.editable && <form className="rounded-lg border border-slate-200 bg-white shadow-sm" onSubmit={e => {
      e.preventDefault();
      if (busy) return;
      void run(async () => {
        if (personal || step === 1) {
          const phone = internationalPhone(fields.country, fields.phone ?? "");
          if (!phone) throw new Error(prefix
            ? "Enter a valid phone number for " + countryName(fields.country) + " (" + prefix + ")."
            : "Enter a complete international phone number starting with +.");
          if (personal) {
            current.current = { ...current.current, phone, contact: fields.company.trim(), email };
            dirty.current = true;
          } else if (phone !== fields.phone) change("phone", phone);
        }
        await flush();
        if (step >= 2) {
          const issue = expiryError(current.current, today);
          if (issue) throw new Error(issue);
        }
        if (!finalStep) { setStep(step + 1); return; }
        if (personal) {
          const result = await request("submit");
          if (result.status !== "delivery_saved") throw new Error("Reload to check your delivery details.");
          revision.current = null;
          if (sample) {
            const next = new URL(sample, window.location.origin);
            next.searchParams.set("country", fields.country);
            window.location.assign(next.pathname + next.search);
          } else {
            setSaved("Delivery details saved for checkout");
          }
          return;
        }
        if (!consent) throw new Error("Please confirm the declaration.");
        await request("submit");
        window.location.reload();
      });
    }}>
      {!personal && <ol className="grid grid-cols-2 gap-1 border-b border-slate-200 p-3 sm:grid-cols-4">
        {steps.map((name,i) => <li key={name} aria-current={i === step ? "step" : undefined}
          className={"rounded px-3 py-2 font-medium " + (i === step ? "bg-blue-700 text-white" : "text-slate-600")}>{i+1}. {name}</li>)}
      </ol>}
      <fieldset disabled={busy} className="min-w-0 space-y-4 p-4 sm:p-5">
        {step === 0 && !snapshot.delivery_only && <fieldset>
          <legend className="font-medium">Who is buying?</legend>
          <div className="mt-1 grid gap-2 sm:grid-cols-2">
            {accountTypes.filter(t => t.value !== "individual" || !snapshot.submitted || personal).map(t => <label key={t.value} className={"flex cursor-pointer gap-3 rounded-md border p-3 " + (kind === t.value ? "border-blue-700 bg-blue-50" : "border-slate-300 bg-white")}>
              <input type="radio" name="account_type" className="mt-1" value={t.value} checked={kind === t.value}
                onChange={() => update(t.value === "individual"
                  ? { account_type: t.value, authorised_id: "", authorised_id_expiry: "", registration: "", business_registration: "", business_registration_expiry: "", tax_registration: "", tax_registration_expiry: "" }
                  : { account_type: t.value })} />
              <span><span className="block font-medium">{t.label}</span><span className="block text-xs text-slate-600">{t.value === "individual" ? "Save your address once. No ID or review." : t.hint}</span></span>
            </label>)}
          </div>
        </fieldset>}
        {personal && <div className="rounded-md bg-blue-50 p-3 text-sm text-blue-950">
          <p className="font-semibold">Shipping details</p>
          {snapshot.delivery_only && <p>Use the recipient’s name and address. Your earlier submission stays separate.</p>}
          <p className="break-all">Account email · {email}</p>
        </div>}
        {step < 2 && <div className={personal ? "grid min-w-0 gap-4 sm:grid-cols-2 sm:[&>div]:col-span-2" : "space-y-4"}>{Object.entries(groups[step]).map(([key,label]) =>
          key === "state" ? <PostalAddress scope={user+":"+org} key={fields.country || "region"} fields={fields} update={update} /> :
          key === "city" || key === "postal" ? null : <label key={key} className="block min-w-0 font-medium">{label}
          {key === "country" ? (
            <span className="mt-1 block">
              <CountryPicker required label={label} countries={countries} value={fields.country ?? ""}
                onChange={country => update({country, state:"", postal:"", city:"", phone:""})}/>
            </span>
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
          <input required minLength={personal ? 2 : undefined} autoComplete={key === "company" && personal ? "name" : key === "address" ? "street-address" : undefined} maxLength={personal ? (key === "company" ? 80 : 120) : 500}
            type={key === "email" ? "email" : "text"}
            pattern={".*\\S.*"}
            className="mt-1 block w-full rounded-md border border-slate-300 p-2 font-normal"
            value={fields[key] ?? ""} onChange={e => change(key, e.target.value)} />
          )}
        </label>)}</div>}
        {step === 2 && <p>{"Upload the documents for " + countryName(fields.country) + " as PDF, JPEG or PNG up to 2 MB each. Contact support if a certificate does not apply."}</p>}
        {step === 3 && <dl className="space-y-2">{[{ account_type: "Account type" }, ...groups].flatMap(group => Object.entries(group).map(([key,label]) =>
          <div className="grid grid-cols-2 gap-2" key={key}><dt className="text-slate-500">{label}</dt><dd className="break-words">{key === "country" ? countryName(fields.country) : key === "account_type" ? (kind === "individual" ? "Personal" : "Company") : fields[key] || "—"}</dd></div>))}</dl>}
        {step >= 2 && Object.entries(documents).map(([key,label]) => (
          <div key={key} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <div className="min-w-0">
              <p className="font-medium text-slate-900">{label}</p>
              <p className="mt-1 text-xs text-slate-600" role="status">
                {fields[key] ? "Uploaded · " + fields[key].split(".").pop()?.toUpperCase()
                  : required.includes(key) ? "Required" : "No file selected"}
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
              {!required.includes(key) && fields[key] && step === 2 && <button type="button" className={secondary} onClick={()=>update({[key]:"",[key+"_expiry"]:""})}>Remove</button>}
              {fields[key] && <button type="button" className={secondary} onClick={() => void run(() => view(fields[key]))}>Preview</button>}
              {step === 2 && (
                <label className="relative inline-flex min-h-11 cursor-pointer items-center gap-2 overflow-hidden rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-800 focus-within:ring-2 focus-within:ring-blue-500 focus-within:ring-offset-2 has-disabled:opacity-50">
                  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
                  </svg>
                  {fields[key] ? "Replace file" : "Choose file"}
                  <input className="absolute inset-0 h-full w-full cursor-pointer opacity-0 file:cursor-pointer" type="file"
                    aria-label={(fields[key] ? "Replace file for " : "Choose file for ") + label}
                    accept="application/pdf,image/jpeg,image/png" required={!fields[key] && required.includes(key)}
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
        {!personal && finalStep && <label className="flex items-start gap-2 rounded bg-slate-50 p-3">
          <input type="checkbox" required checked={consent} onChange={e => setConsent(e.target.checked)} />
          I am authorised to represent this business and confirm that these details and documents are accurate.
        </label>}
      </fieldset>
      {error && <p role="alert" className="px-5 pb-3 text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 p-4">
        <span role="status" className="mr-auto text-slate-600">{busy ? "Working…" : saved}</span>
        {step > 0 && <button type="button" className={secondary} disabled={busy} onClick={() => { setStep(step-1); setConsent(false); }}>Back</button>}
        {!personal && <button type="button" className={secondary} disabled={busy} onClick={() => void run(flush)}>Save draft</button>}
        <button className={primary} disabled={busy || (!personal && finalStep && !consent)}>{personal ? (sample ? "Save & continue to checkout" : "Save delivery details") : finalStep ? "Submit for review" : "Continue"}</button>
      </div>
    </form>}
    {preview && <dialog open aria-label="Document preview" className="fixed inset-0 z-50 m-auto w-11/12 max-w-3xl rounded-lg border bg-white p-4 shadow-xl">
      <button type="button" className={secondary} onClick={() => setPreview("")}>Close preview</button>
      <iframe title="Document" className="mt-2 h-[65vh] w-full" src={preview} />
    </dialog>}
  </div>;
}
