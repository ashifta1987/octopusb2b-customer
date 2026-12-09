import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, EmptyState, LoadFailed } from "@/components/catalogue/parts";
import { Card, KV, Muted, PageHead, Table, TwoCol, formatDate } from "@/components/detail";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { humanise, money } from "@/lib/status";
import type { Database } from "@/lib/database.types";
import Link from "next/link";
import { PAY } from "@/lib/payments";

export const dynamic = "force-dynamic";

type T = Database["public"]["Tables"];
type Project = Pick<
  T["tk_client_projects"]["Row"],
  "id" | "code" | "title" | "stage" | "status" | "city" | "country" | "floor_area_m2" | "budget_cents" | "currency" | "target_open_on" | "catalogue_project_id" | "plan" | "updated_at" | "stage_changed_at"
>;
type Stage = Pick<T["tk_stages"]["Row"], "code" | "name" | "client_text" | "seq">;
type QuoteLine = Pick<T["tk_client_quote_lines"]["Row"], "id" | "line_no" | "description" | "qty" | "unit_price_cents" | "total_cents">;
type ClientQuote = Pick<T["tk_client_quotes"]["Row"], "id" | "status" | "total_cents" | "currency" | "valid_until" | "version">;

export default async function TurnkeyProjectsPage() {
  const { supabase, user, orgIds } = await getViewer();
  const head = (
    <PageHead
      title="My turnkey projects"
      actions={
        <>
          <ButtonLink href="/turnkey">Browse projects</ButtonLink>
          <ButtonLink href="/turnkey-projects/new" primary>
            Start an enquiry
          </ButtonLink>
        </>
      }
    />
  );
  const gate = gateState(user, orgIds, "your turnkey projects", "Turnkey projects");
  if (gate) return <Shell>{head}{gate}</Shell>;

  // tk_client_projects is read directly (RLS-scoped; no list function exists).
  const [projects, stages] = await Promise.all([
    supabase
      .from("tk_client_projects")
      .select("id, code, title, stage, status, city, country, floor_area_m2, budget_cents, currency, target_open_on, catalogue_project_id, plan, updated_at, stage_changed_at")
      .order("updated_at", { ascending: false })
      .returns<Project[]>(),
    supabase.from("tk_stages").select("code, name, client_text, seq").order("seq", { ascending: true }).returns<Stage[]>(),
  ]);
  if (projects.error) console.error("[turnkey-projects] tk_client_projects failed:", projects.error.message);
  if (stages.error) console.error("[turnkey-projects] tk_stages failed:", stages.error.message);

  const list = projects.data ?? [];
  const stageBy = new Map((stages.data ?? []).map((s) => [s.code, s]));
  const current = list[0];

  let quote: ClientQuote | null = null;
  let lines: QuoteLine[] = [];
  if (current) {
    const q = await supabase
      .from("tk_client_quotes")
      .select("id, status, total_cents, currency, valid_until, version")
      .eq("project_id", current.id)
      .order("version", { ascending: false })
      .limit(1)
      .returns<ClientQuote[]>();
    quote = q.data?.[0] ?? null;
    if (quote) {
      const l = await supabase
        .from("tk_client_quote_lines")
        .select("id, line_no, description, qty, unit_price_cents, total_cents")
        .eq("quote_id", quote.id)
        .order("line_no", { ascending: true })
        .returns<QuoteLine[]>();
      lines = l.data ?? [];
    }
  }

  if (projects.error) return <Shell>{head}<LoadFailed what="Your turnkey projects" /></Shell>;
  if (!current)
    return (
      <Shell>
        {head}
        <EmptyState
          title="No turnkey projects yet."
          body="Pick a business from the turnkey catalogue, or describe your own. A survey drawing comes back within a week of the enquiry."
          action={{ label: "Start an enquiry", href: "/turnkey-projects/new" }}
        />
      </Shell>
    );

  const stage = stageBy.get(current.stage);
  const seq = stage?.seq ?? 0;

  return (
    <Shell>
      {head}
      <TwoCol
        aside={
          <>
            <Card title="On this project">
              <KV
                rows={[
                  ["Site", [current.city, current.country].filter(Boolean).join(", ") || "—"],
                  ["Floor area", current.floor_area_m2 ? `${current.floor_area_m2.toLocaleString()} sqm` : "—"],
                  ["Target opening", formatDate(current.target_open_on) ?? "—"],
                  ["Terms", "Per supplier, see the BOQ"],
                ]}
              />
            </Card>
            <Card title="How it is paid">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Approve the bill of quantities and the quote follows. Accepting it issues the proforma invoice:{" "}
                {PAY.termsLine} {PAY.confirmNote}
              </p>
            </Card>
            <Card title="Visit the factories">
              <p className="text-[12px] text-[#6B7280]">See the lines running before you commit.</p>
              <div className="mt-2">
                <ButtonLink href={`/visit-china/new?project=${current.id}`}>Request a visit</ButtonLink>
              </div>
            </Card>
          </>
        }
      >
        <Card title={`${current.code} · ${current.title}`} aside={<Chip tone="blue">{stage?.name ?? humanise(current.stage)}</Chip>}>
          {stage?.client_text && <p className="text-[13px] text-[#374151]">{stage.client_text}</p>}
          {(stages.data ?? []).length > 0 && (
            <ol className="mt-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${(stages.data ?? []).length}, minmax(0, 1fr))` }}>
              {(stages.data ?? []).map((s) => (
                <li key={s.code} className="min-w-0">
                  <div className={`h-1 rounded-full ${s.seq <= seq ? "bg-primary" : "bg-line"}`} />
                  <div className={`mt-1 truncate text-[11px] ${s.seq === seq ? "font-semibold text-heading" : "text-[#6B7280]"}`}>{s.name}</div>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card title="Bill of quantities" aside={quote ? `Version ${quote.version} · ${humanise(quote.status)}` : undefined}>
          {lines.length === 0 ? (
            <Muted>The bill of quantities is drawn up after the survey and layout. It appears here for your sign-off.</Muted>
          ) : (
            <>
              <Table
                caption={`Equipment and works on ${current.code}`}
                head={[{ label: "Item" }, { label: "Qty", align: "right" }, { label: "Unit", align: "right" }, { label: "Amount", align: "right" }]}
              >
                {lines.map((l) => (
                  <tr key={l.id}>
                    <td className="text-heading">{l.description}</td>
                    <td className="text-right tabular-nums">{l.qty}</td>
                    <td className="text-right tabular-nums">{money(l.unit_price_cents, quote?.currency)}</td>
                    <td className="text-right tabular-nums">{money(l.total_cents, quote?.currency)}</td>
                  </tr>
                ))}
              </Table>
              <div className="mt-2 flex justify-between text-[13px]">
                {/* BRIEF §6: never label a BOQ subtotal with a single Incoterm. */}
                <span className="text-[#6B7280]">Subtotal — terms vary by supplier</span>
                <span className="font-semibold text-heading tabular-nums">{money(quote?.total_cents, quote?.currency)}</span>
              </div>
              <p className="mt-2 text-[12px] text-[#6B7280]">
                To approve or change the BOQ, talk to your project team. Online approval is not available yet.
              </p>
            </>
          )}
        </Card>

        <section>
          <h2 className="mb-2 text-[14px] font-[650] text-heading">All your enquiries</h2>
          <Table caption="Your turnkey enquiries" head={[{ label: "Project" }, { label: "What" }, { label: "Stage" }, { label: "Updated" }]}>
            {list.map((p) => (
              <tr key={p.id}>
                <td className="font-mono text-[12px] font-semibold text-heading">{p.code}</td>
                <td>
                  {p.catalogue_project_id ? (
                    <Link href={`/turnkey/${encodeURIComponent(p.catalogue_project_id)}`} className="text-primary">
                      {p.title}
                    </Link>
                  ) : (
                    p.title
                  )}
                </td>
                <td>{stageBy.get(p.stage)?.name ?? humanise(p.stage)}</td>
                <td>{formatDate(p.updated_at) ?? "—"}</td>
              </tr>
            ))}
          </Table>
        </section>
      </TwoCol>
    </Shell>
  );
}
