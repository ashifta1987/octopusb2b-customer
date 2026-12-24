import {SeaFreight} from "@/components/SeaFreight";
import {projectFreightStage} from "@/lib/sea-freight";
import { CommerceSteps } from "@/components/CommerceSteps";
import {PurchaseGate} from "@/components/PurchaseControls";
import {rpc} from "@/lib/rpc";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import { Shell, preloadShell } from "@/components/shell/Shell";
import { ButtonLink, Chip, EmptyState, LoadFailed } from "@/components/catalogue/parts";
import { Card, KV, Muted, PageHead, Table, TwoCol, formatDate } from "@/components/detail";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { humanise, money } from "@/lib/status";
import type { Database } from "@/lib/database.types";
import Link from "next/link";

export const dynamic = "force-dynamic";

type T = Database["public"]["Tables"];
type Project = Pick<
  T["tk_client_projects"]["Row"],
  "id" | "code" | "title" | "stage" | "status" | "city" | "country" | "floor_area_m2" | "budget_cents" | "currency" | "target_open_on" | "catalogue_project_id" | "plan" | "updated_at" | "stage_changed_at"
>;
type Stage = Pick<T["tk_stages"]["Row"], "code" | "name" | "client_text" | "seq">;
type QuoteLine = Pick<T["tk_client_quote_lines"]["Row"], "id" | "line_no" | "description" | "qty" | "unit_price_cents" | "total_cents">;
type ClientQuote = Pick<T["tk_client_quotes"]["Row"], "id" | "status" | "total_cents" | "currency" | "valid_until" | "version" | "deposit_cents" | "deposit_pct" | "updated_at" | "message">;

async function decide(project:string,id:string,updated:string,form:FormData){
  "use server";
  const {supabase,user}=await getViewer();
  const back="/turnkey-projects?project="+encodeURIComponent(project);
  if(!user) redirect("/sign-in?next="+encodeURIComponent(back));
  const {data:q}=await supabase.from("tk_client_quotes").select("id,status,updated_at,deposit_cents,total_cents").eq("project_id",project).order("version",{ascending:false}).limit(1).maybeSingle().returns<Pick<ClientQuote,"id"|"status"|"updated_at"|"deposit_cents"|"total_cents">|null>();
  const decision=form.get("decision");
  const comment=String(form.get("comment")??"").trim();
  if(!q || q.id!==id || q.updated_at!==updated || q.status!=="sent" || comment.length>2000 ||
    !(decision==="accept" && form.get("confirm")==="yes" && q.deposit_cents!=null && q.deposit_cents>=0 && q.deposit_cents<=q.total_cents || decision==="changes" && comment.length>0))redirect(back+"&result=review");
  const {error}=await rpc(supabase,"tk_decide_client_quote",{p_quote:id,p_decision:String(decision),p_comment:comment});
  revalidatePath("/turnkey-projects");
  redirect(back+"&result="+(error?"review":decision));
}
export default async function TurnkeyProjectsPage({searchParams}:{searchParams:Promise<{project?:string;result?:string}>}) {
  preloadShell();
  const sp=await searchParams;
  const { supabase, user, orgIds } = await getViewer();
  const head = (
    <PageHead
      title="My setup projects"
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
  const gate = gateState(user, orgIds, "your setup projects", "Business setup");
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
  const current = list.find(p=>p.id===sp.project||p.code===sp.project) ?? (sp.project ? undefined : list[0]);

  let quote: ClientQuote | null = null;
  let lines: QuoteLine[] = [];
  let quoteFailed = false;
  if (current) {
    const q = await supabase
      .from("tk_client_quotes")
      .select("id, status, total_cents, currency, valid_until, version, deposit_cents, deposit_pct, updated_at, message")
      .eq("project_id", current.id)
      .order("version", { ascending: false })
      .limit(1)
      .returns<ClientQuote[]>();
    quoteFailed = Boolean(q.error);
    quote = q.data?.[0] ?? null;
    if (quote) {
      const l = await supabase
        .from("tk_client_quote_lines")
        .select("id, line_no, description, qty, unit_price_cents, total_cents")
        .eq("quote_id", quote.id)
        .order("line_no", { ascending: true })
        .returns<QuoteLine[]>();
      quoteFailed = Boolean(l.error);
      lines = l.data ?? [];
    }
  }

  if (projects.error) return <Shell>{head}<LoadFailed what="Your setup projects" /></Shell>;
  if (!current && sp.project) return <Shell>{head}<EmptyState title="Project unavailable" body="Check the link or select another project." action={{label:"All my projects", href:"/turnkey-projects"}} /></Shell>;
  if (!current)
    return (
      <Shell>
        {head}
        <EmptyState
          title="No turnkey projects yet."
          body="Pick a business from the turnkey catalogue, or describe your own. We’ll confirm the consultation fee before work begins."
          action={{ label: "Start an enquiry", href: "/turnkey-projects/new" }}
        />
      </Shell>
    );

  const stage = stageBy.get(current.stage);
  const seq = stage?.seq ?? 0;
  const accepted = quote?.status === "accepted";
  const deposit = quote?.deposit_cents;
  const validDeposit = quote && deposit != null && deposit >= 0 && deposit <= quote.total_cents;
  const reviewable = quote?.status === "sent" && current.status === "open" &&
    (!quote.valid_until || quote.valid_until >= new Date().toISOString().slice(0,10));

  return (
    <Shell>
      {head}
      <CommerceSteps journey="turnkey" current={accepted ? 2 : quote ? 1 : 0} />
      {sp.result && <p className="mb-3 rounded border bg-white p-3" role="status">{sp.result==="sent" && current.stage==="enquiry"?"Enquiry received. We’ll confirm the consultation fee before work begins.":sp.result==="accept"?"Quote accepted. Review the deposit invoice in Documents.":sp.result==="changes"?"Changes requested.":"Could not confirm your decision. Review the latest version and expiry date."}</p>}
      {accepted && <div className="journey-note mb-4 flex flex-wrap items-center justify-between gap-3">
        <strong>Quote accepted</strong><ButtonLink href="/documents" primary>View invoice documents</ButtonLink>
      </div>}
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
            <Card title="Deposit and payment">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Review the current quote and supplier terms. Acceptance issues a deposit invoice. Payment is separate.
              </p>
            </Card>
            <SeaFreight kind="project" code={current.code} stage={projectFreightStage(current)}/>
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
            <ol className="mt-3 grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(112px,100%),1fr))" }}>
              {(stages.data ?? []).map((s) => (
                <li key={s.code} className="min-w-0">
                  <div className={`h-1 rounded-full ${s.seq <= seq ? "bg-primary" : "bg-line"}`} />
                  <div className={`mt-1 break-words text-[12px] ${s.seq === seq ? "font-semibold text-heading" : "text-[#6B7280]"}`}>{s.name}</div>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card title="Bill of quantities" aside={quote ? `Version ${quote.version} · ${humanise(quote.status)}` : undefined}>
          {quoteFailed ? <LoadFailed what="The latest quote" /> : lines.length === 0 ? (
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
              {quote && <dl className="journey-summary mt-3">
                <div><dt>Quote total</dt><dd>{money(quote.total_cents,quote.currency)}</dd></div>
                <div><dt>Deposit</dt><dd>{validDeposit && deposit != null ? money(deposit,quote.currency) : "Pending confirmation"}</dd></div>
                {validDeposit && deposit != null && <div><dt>Balance after deposit</dt><dd>{money(quote.total_cents-deposit,quote.currency)}</dd></div>}
              </dl>}
              <p className="mt-2 text-xs text-slate-600">Delivery terms vary by supplier. Accepting a quote issues a deposit invoice. Payment is separate.</p>
              {quote && <div className="mt-4 space-y-3 border-t pt-3 text-sm">
                <p>{quote.message}</p>
                <p>Valid until {quote.valid_until ?? "no expiry specified"}</p>
                {reviewable && <>
                  <PurchaseGate kind="turnkey" id={quote.id}/>
                  {validDeposit && quote.deposit_cents != null && <div className="journey-note">
                    <form className="mt-3 space-y-3" action={decide.bind(null,current.id,quote.id,quote.updated_at)}>
                      <label className="block"><input required type="checkbox" name="confirm" value="yes"/> I am authorized to accept version {quote.version} for {money(quote.total_cents,quote.currency)} and request a deposit invoice for {money(quote.deposit_cents,quote.currency)}.</label>
                      <button name="decision" value="accept" className="min-h-12 w-full rounded-button bg-primary px-4 py-2 font-semibold text-white hover:bg-primary-hover">Accept quote and issue invoice</button>
                    </form>
                  </div>}
                  <details><summary className="cursor-pointer font-semibold text-primary">Request changes</summary>
                    <form action={decide.bind(null,current.id,quote.id,quote.updated_at)}>
                      <label>What needs changing?<textarea name="comment" className="my-2 block w-full rounded border p-2" required maxLength={2000}/></label>
                      <button className="rounded border border-primary px-3 py-2 text-primary" name="decision" value="changes">Send change request</button>
                    </form>
                  </details>
                </>}
              </div>}
            </>
          )}
        </Card>

        <section>
          <h2 className="mb-2 text-[14px] font-[650] text-heading">All your enquiries</h2>
          <Table caption="Your turnkey enquiries" head={[{ label: "Project" }, { label: "What" }, { label: "Stage" }, { label: "Updated" }]}>
            {list.map((p) => (
              <tr key={p.id}>
                <td className="font-mono text-[12px] font-semibold text-heading"><Link className="text-primary" href={"/turnkey-projects?project="+p.id}>{p.code} →</Link></td>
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
