"use client";
import { ProductSummary } from "@/components/catalogue/ProductSummary";
import { useState, useActionState, startTransition } from "react";
import { submitEnquiry } from "./actions";

export function EnquiryForm({children}: {children: React.ReactNode}) {
  const [state, send, pending] = useActionState(submitEnquiry, null);
  return <form action={send} onSubmit={event => {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    startTransition(() => send(form));
  }}>
    <fieldset disabled={pending} className="min-w-0">{children}</fieldset>
    {state && !pending && <p role="alert" className="my-3 text-sm text-red-800">{state.message}</p>}
    <button disabled={pending} className="mt-4 rounded-button bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
      {pending ? "Sending…" : "Send enquiry"}
    </button>
  </form>;
}

type Project = { project_id: string; title: string; category: string; image: string | null; short_reason: string | null };

export function ProjectPicker({ projects, preset, className }: { projects: Project[]; preset: string; className: string }) {
  const [id, select] = useState(preset);
  const project = projects.find(p => p.project_id === id);
  return <>
    <label className="block text-xs font-semibold">Business type
    <select name="catalogue_project" value={id} className={className} onChange={event => select(event.target.value)}>
      <option value="">Something else</option>
      {projects.map(p => <option key={p.project_id} value={p.project_id}>{p.title} — {p.category}</option>)}
    </select></label>
    {project && <div className="mt-2"><ProductSummary key={id} title={project.title} image={project.image} description={project.short_reason} /></div>}
  </>;
}
