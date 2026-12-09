import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, EmptyState, LoadFailed } from "@/components/catalogue/parts";
import { Card, Intro, KV, PageHead, Table, TwoCol, formatDate } from "@/components/detail";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { humanise } from "@/lib/status";
import type { Database } from "@/lib/database.types";

export const dynamic = "force-dynamic";

type BrandProject = Pick<
  Database["public"]["Tables"]["brand_projects"]["Row"],
  "id" | "ref" | "status" | "brand_name" | "product_id" | "product_link" | "quantity" | "method" | "packaging" | "markets" | "needed_by" | "created_at" | "status_changed_at"
>;

function tone(s: string) {
  const v = s.toLowerCase();
  if (/approv|done|complete|deliver/.test(v)) return "green" as const;
  if (/proof|sample|review|waiting|await/.test(v)) return "amber" as const;
  if (/cancel|reject|closed/.test(v)) return "grey" as const;
  return "blue" as const;
}

export default async function BrandPage() {
  const { supabase, user, orgIds } = await getViewer();
  const head = (
    <>
      <PageHead
        title="Make My Brand"
        actions={
          <ButtonLink href="/brand/new" primary>
            Start a brand job
          </ButtonLink>
        }
      />
      <Intro>
        Your logo, colourway, retail box, manual and barcodes produced with the factory run. A digital proof first, then a
        physical pre-production sample before mass assembly.
      </Intro>
    </>
  );
  const gate = gateState(user, orgIds, "your brand jobs", "Brand jobs");
  if (gate) return <Shell>{head}{gate}</Shell>;

  // brand_projects is read directly (RLS-scoped; no customer list function).
  const { data, error } = await supabase
    .from("brand_projects")
    .select("id, ref, status, brand_name, product_id, product_link, quantity, method, packaging, markets, needed_by, created_at, status_changed_at")
    .order("created_at", { ascending: false })
    .returns<BrandProject[]>();
  if (error) console.error("[brand] brand_projects failed:", error.message);
  const jobs = data ?? [];

  const ids = [...new Set(jobs.map((j) => j.product_id).filter((x): x is string => Boolean(x)))];
  const titles = new Map<string, string>();
  if (ids.length) {
    const t = await supabase.from("products").select("id, title").in("id", ids).returns<{ id: string; title: string }[]>();
    for (const p of t.data ?? []) titles.set(p.id, p.title);
  }
  const current = jobs[0];
  const history = current ? await rpc(supabase, "brand_project_history", { p_id: current.id }) : { data: [], error: null };
  if (history.error) console.error("[brand] brand_project_history failed:", history.error.message);

  return (
    <Shell>
      {head}
      <TwoCol
        aside={
          <>
            <Card title="Lead time it adds">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                A digital proof, then a physical sample, then the run. Your project team gives the dates for your job.
              </p>
            </Card>
            <Card title="Print files we need">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Vector artwork (AI, PDF or SVG) at 1:1 with 3mm bleed and fonts outlined. We convert raster artwork, but
                the factory will not guarantee the result.
              </p>
            </Card>
          </>
        }
      >
        {error ? (
          <LoadFailed what="Your brand jobs" />
        ) : !current ? (
          <EmptyState
            title="No brand jobs yet."
            body="Put your brand on any sourcing product. Branding is quoted with the run."
            action={{ label: "Start a brand job", href: "/brand/new" }}
          />
        ) : (
          <>
            <Card
              title={`${current.ref} · ${current.brand_name ?? (current.product_id ? titles.get(current.product_id) : null) ?? "Brand job"}`}
              aside={<Chip tone={tone(current.status)}>{humanise(current.status)}</Chip>}
            >
              <KV
                rows={[
                  ["Product", (current.product_id && titles.get(current.product_id)) || current.product_link || "—"],
                  ["Run quantity", current.quantity != null ? current.quantity.toLocaleString() : "—"],
                  ["Method", current.method ? humanise(current.method) : "—"],
                  ["Markets", current.markets.join(", ") || "—"],
                  ["Needed by", formatDate(current.needed_by) ?? "—"],
                ]}
              />
              {(history.data ?? []).length > 0 && (
                <ol className="mt-3 space-y-1 border-t border-line pt-3 text-[12px]">
                  {(history.data ?? []).map((h, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="w-24 shrink-0 text-[#6B7280]">{formatDate(h.at)}</span>
                      <span className="text-heading">{humanise(h.to_status)}</span>
                      {h.reason && <span className="text-[#6B7280]">· {h.reason}</span>}
                    </li>
                  ))}
                </ol>
              )}
              <p className="mt-3 text-[12px] text-[#6B7280]">
                Proof and sample approvals are handled with your project team for now.
              </p>
            </Card>

            <section>
              <h2 className="mb-2 text-[14px] font-[650] text-heading">Your brand jobs</h2>
              <Table caption="Make My Brand jobs" head={[{ label: "Job" }, { label: "Product" }, { label: "Stage" }, { label: "Run qty", align: "right" }, { label: "Started" }]}>
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td className="font-mono text-[12px] font-semibold text-heading">{j.ref}</td>
                    <td className="max-w-[260px] truncate">{(j.product_id && titles.get(j.product_id)) || j.brand_name || "—"}</td>
                    <td>
                      <Chip tone={tone(j.status)}>{humanise(j.status)}</Chip>
                    </td>
                    <td className="text-right tabular-nums">{j.quantity?.toLocaleString() ?? "—"}</td>
                    <td>{formatDate(j.created_at) ?? "—"}</td>
                  </tr>
                ))}
              </Table>
            </section>
          </>
        )}
      </TwoCol>
    </Shell>
  );
}
