import { Shell } from "@/components/shell/Shell";
import { ButtonLink, EmptyState, firstParam } from "@/components/catalogue/parts";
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
  const [{ data: projects, error }, retention] = await Promise.all([
    supabase.from("tk_client_projects").select("id, code, title").order("updated_at", { ascending: false })
      .returns<{ id: string; code: string; title: string }[]>(),
    retentionText(supabase),
  ]);
  if (error) console.error("[visit-china/new] tk_client_projects failed:", error.message);
  const list = (projects ?? []).map((p) => ({ id: p.id, label: `${p.code} · ${p.title}` }));

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <div className="mb-4">
        <PageHead title="Request a visit" actions={<ButtonLink href="/visit-china">Cancel</ButtonLink>} />
      </div>
      {list.length === 0 ? (
        <EmptyState
          title="A visit is planned around a turnkey project."
          body="Start a turnkey enquiry first; the visit is then attached to it."
          action={{ label: "Start a turnkey enquiry", href: "/turnkey-projects/new" }}
        />
      ) : (
        <TripForm projects={list} presetProject={list.some((p) => p.id === preset) ? preset : list[0].id} retention={retention} />
      )}
    </Shell>
  );
}
