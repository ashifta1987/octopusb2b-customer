import { Shell } from "@/components/shell/Shell";
import { ButtonLink, EmptyState, LoadFailed, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, PageHead } from "@/components/detail";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { retentionText } from "@/lib/passports";
import { TripForm } from "./client";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };

export default async function TripNewPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const preset = firstParam(sp.project) ?? "";
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "Visit China", href: "/visit-china" }, { label: "Request a visit" }];
  const gate = gateState(user, orgIds, "the visit request form", "Factory visits");
  if (gate)
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="Request a visit" />
        {gate}
      </Shell>
    );

  // tk_request_trip needs a project. Projects are the organisation's turnkey
  // projects (tk_client_projects, RLS-scoped).
  const [{ data: projects, error }, retention, visits] = await Promise.all([
    supabase.from("tk_client_projects").select("id, code, title").eq("status","open").order("updated_at", { ascending: false })
      .returns<{ id: string; code: string; title: string }[]>(),
    retentionText(supabase),
    supabase.from("tk_trips").select("id, project_id").in("status", ["requested","confirmed"]).returns<{id:string;project_id:string}[]>(),
  ]);
  if (error) console.error("[visit-china/new] tk_client_projects failed:", error.message);
  const all = (projects ?? []).map((p) => ({ id: p.id, label: `${p.code} · ${p.title}` }));

  const active = visits.data ?? [];
  const list = all.filter(p => !active.some(t => t.project_id === p.id));
  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <div className="mb-4">
        <PageHead title="Request a visit" actions={<ButtonLink href="/visit-china">Cancel</ButtonLink>} />
      </div>
      {active.length > 0 && <div className="mb-4 flex flex-wrap items-center gap-2 rounded-card border border-line bg-white p-3">
        <strong className="text-sm">Existing visits</strong>
        {active.map(t => <ButtonLink key={t.id} href={"/visit-china/"+t.id}>{all.find(p => p.id === t.project_id)?.label ?? "View itinerary"}</ButtonLink>)}
      </div>}
      {error || visits.error ? <LoadFailed what="Available projects" /> : list.length === 0 && all.length ? <p>Each open project already has a visit. Select one above to review dates or request changes.</p> : list.length === 0 ? (
        <EmptyState
          title="A visit is planned around a turnkey project."
          body="Start a turnkey enquiry first; the visit is then attached to it."
          action={{ label: "Start a turnkey enquiry", href: "/turnkey-projects/new" }}
        />
      ) : (
        <TripForm projects={list} presetProject={list.some((p) => p.id === preset) ? preset : ""} retention={retention} />
      )}
    </Shell>
  );
}
