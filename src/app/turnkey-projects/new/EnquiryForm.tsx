"use client";
import { Photo } from "@/components/catalogue/Photo";
import { Field } from "@/components/forms";
import { filterProjects, nextName } from "./projects";
import ui from "./gallery.module.css";
import { useRef, useState, useActionState, startTransition } from "react";
import { submitEnquiry } from "./actions";

export function ProjectDetails({className}: {className:string}) {
  const [length, setLength] = useState(0);
  return <>
    <textarea name="plan" required minLength={20} maxLength={3500} rows={3} className={className}
      aria-describedby="plan-length" placeholder="Machines, layout, payment system, installation…"
      onChange={event => {
        const field = event.currentTarget;
        const count = field.value.trim().length;
        field.setCustomValidity(count < 20 ? "Enter at least 20 characters of project details." : "");
        setLength(count);
      }} />
    <span id="plan-length" className="mt-1 block text-xs text-slate-600">
      {length < 20 ? (length ? (20 - length) + " more characters needed" : "Required · 20 to 3,500 characters") : length.toLocaleString("en-US") + " / 3,500 characters"}
    </span>
  </>;
}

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
    <button disabled={pending} className="mt-4 min-h-12 w-full rounded-button bg-primary hover:bg-primary-hover px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
      {pending ? "Sending…" : "Send enquiry"}
    </button>
  </form>;
}

type Project = { project_id: string; title: string; category: string; image: string | null; short_reason: string | null };

export function ProjectPicker({ projects, preset, className }: { projects: Project[]; preset: string; className: string }) {
  const [project, select] = useState(() => projects.find(p => p.project_id === preset));
  const [name, rename] = useState(project?.title ?? "");
  const [renameOpen, setRenameOpen] = useState(false);
  const [query, search] = useState("");
  const [category, filter] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const categories = Array.from(new Set(projects.map(p => p.category)));
  const matches = filterProjects(projects, category, query);

  function choose(next?: Project) {
    rename(nextName(name, project?.title ?? "", next?.title ?? ""));
    setRenameOpen(false);
    select(next);
    dialog.current?.close();
  }

  return <>
    <input type="hidden" name="catalogue_project" value={project?.project_id ?? ""} />
    <button type="button" className={ui.trigger} aria-haspopup="dialog" onClick={() => {
      search(""); filter(""); results.current?.scrollTo(0,0);
      dialog.current?.showModal();
    }}>
      {project?.image ? <span className={ui.thumb}><Photo src={project.image} alt="" sizes="88px" /></span> : <span className={ui.plus}>+</span>}
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-slate-600">{project?.category ?? "Business type"}</span>
        <strong className="block text-base">{project?.title ?? "Choose a project"}</strong>
        <span className="text-sm font-semibold text-primary">{project ? "Change project" : "Browse projects"} →</span>
      </span>
    </button>
    {project?.short_reason && <p className="mt-2 text-sm text-slate-600">{project.short_reason}</p>}
    <dialog ref={dialog} aria-labelledby="gallery-title" className={ui.gallery}>
      <div className={ui.tools}>
        <div className="flex items-center justify-between gap-2">
          <h2 id="gallery-title" className="text-lg font-bold">Choose a project</h2>
          <button type="button" className={ui.close} aria-label="Close gallery" onClick={() => dialog.current?.close()}>×</button>
        </div>
        <div className={ui.filters}>
          <input type="search" value={query} placeholder="Search projects" aria-label="Search projects"
            onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }}
            onChange={e => { search(e.target.value); results.current?.scrollTo(0,0); }} />
          <select aria-label="Project category" value={category} onChange={e => { filter(e.target.value); results.current?.scrollTo(0,0); }}>
            <option value="">All categories</option>
            {categories.map(c => <option key={c}>{c}</option>)}
          </select>
        </div>
      </div>
      <div ref={results} className={ui.results}>
        <p role="status" className="text-sm text-slate-600">{matches.length === 0 ? "No matches. Try another search or category." : matches.length + (matches.length === 1 ? " project" : " projects")}</p>
        {categories.map(c => {
          const group = matches.filter(p => p.category === c);
          return group.length > 0 && <section key={c}>
            <h3 className="mb-2 mt-4 font-bold">{c}</h3>
            <div className={ui.grid}>
              {group.map(p => <button type="button" key={p.project_id} className={ui.tile}
                aria-pressed={project?.project_id === p.project_id} onClick={() => choose(p)}>
                <span className={ui.photo}>
                  {p.image ? <Photo src={p.image} alt="" sizes="(max-width: 600px) 45vw, 230px" /> : <span>{p.title.slice(0,1)}</span>}
                  {project?.project_id === p.project_id && <span aria-hidden className={ui.check}>✓</span>}
                </span>
                <strong>{p.title}</strong>
              </button>)}
            </div>
          </section>;
        })}
      </div>
      <button type="button" className={ui.custom} onClick={() => choose()}>+ Describe my own project</button>
    </dialog>
    {project && name === project.title && name.trim() && name.length <= 160 && !renameOpen ? (
      <>
        <input type="hidden" name="title" value={name} />
        <button type="button" className="min-h-11 text-sm font-semibold text-primary underline" onClick={() => setRenameOpen(true)}>
          Rename project
        </button>
      </>
    ) : <div className="mt-4">
      <Field label="Project name" help="For example, Coffee shop in Dubai">
        <input name="title" maxLength={160} required value={name} onChange={e => rename(e.target.value)} className={className} />
      </Field>
    </div>}
  </>;
}
