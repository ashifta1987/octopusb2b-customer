import { Shell } from "@/components/shell/Shell";
import { Chip, EmptyState, LoadFailed, firstParam, withParams } from "@/components/catalogue/parts";
import { Card, Muted, PageHead, TwoCol, formatDate } from "@/components/detail";
import { createClient } from "@/lib/supabase/server";
import { readTermsSections } from "@/lib/untyped";
import type { Database } from "@/lib/database.types";
import Link from "next/link";

export const dynamic = "force-dynamic";

type Terms = Pick<Database["public"]["Tables"]["terms_versions"]["Row"], "id" | "kind" | "version" | "status" | "published_at" | "sections">;
type Search = { [key: string]: string | string[] | undefined };

const KIND_LABEL: Record<string, string> = { general: "Terms and conditions", group_buy: "Group order terms" };

/**
 * Terms are rendered ONLY from terms_versions (public read; RLS shows
 * published and superseded). No legal wording is written in this file: the
 * design board's clause text was mock data. Accepting terms has no customer
 * function (GAPS #5), so there is no accept button.
 */
export default async function TermsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const kind = firstParam(sp.kind) ?? "general";
  const wanted = firstParam(sp.v);
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("terms_versions")
    .select("id, kind, version, status, published_at, sections")
    .order("published_at", { ascending: false })
    .returns<Terms[]>();
  if (error) console.error("[terms] terms_versions failed:", error.message);

  const all = data ?? [];
  const kinds = [...new Set(all.map((t) => t.kind))];
  const versions = all.filter((t) => t.kind === kind);
  const current = versions.find((t) => t.version === wanted) ?? versions.find((t) => t.status === "published") ?? versions[0];
  const sections = current ? readTermsSections(current.sections) : [];

  return (
    <Shell>
      <PageHead
        title={KIND_LABEL[kind] ?? "Terms"}
        chips={
          <>
            {current && <Chip tone={current.status === "published" ? "green" : "grey"}>Version {current.version}</Chip>}
            <Chip tone="grey">Hong Kong law</Chip>
          </>
        }
      />
      {current?.published_at && (
        <p className="mt-1 text-[12px] text-[#6B7280]">
          {current.status === "published" ? "In force from" : "Superseded version, published"} {formatDate(current.published_at)}. The version
          attached to your proforma invoice is the one that governs that order.
        </p>
      )}

      <TwoCol
        aside={
          <>
            <Card title="Documents">
              <ul className="space-y-1.5 text-[13px]">
                {kinds.map((k) => (
                  <li key={k}>
                    <Link href={withParams("/terms", { kind: k })} className={k === kind ? "font-semibold text-heading" : "text-primary"}>
                      {KIND_LABEL[k] ?? k}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Versions">
              <ul className="space-y-1.5 text-[13px]">
                {versions.map((v) => (
                  <li key={v.id} className="flex justify-between gap-2">
                    <Link href={withParams("/terms", { kind, v: v.version })} className={v.id === current?.id ? "font-semibold text-heading" : "text-primary"}>
                      {v.version}
                    </Link>
                    <span className="text-[12px] text-[#6B7280]">{v.status === "published" ? "in force" : "superseded"}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Questions">
              <p className="text-[12px] text-[#6B7280]">
                Disputes are resolved by arbitration at HKIAC under Hong Kong law.
              </p>
              <div className="mt-2">
                <Link href="/support/new?topic=terms" className="text-[12px] font-semibold text-primary">
                  Ask about the terms
                </Link>
              </div>
            </Card>
          </>
        }
      >
        {error ? (
          <LoadFailed what="The terms" />
        ) : !current ? (
          <EmptyState title="No terms are published yet." />
        ) : sections.length === 0 ? (
          <Muted>This version has no sections to show.</Muted>
        ) : (
          <div className="flex flex-col gap-3">
            {sections.map((s, i) => (
              <section key={i} className="rounded-card border border-line bg-white p-4">
                <h2 className="text-[14px] font-[650] text-heading">
                  {s.no != null && <span className="mr-2 text-[#6B7280]">{s.no}</span>}
                  {s.heading ?? "Section"}
                </h2>
                {s.body && (
                  <div className="mt-1.5 space-y-2 text-[13px] leading-5 text-[#374151]">
                    {s.body.split(/\n{2,}/).map((p, j) => (
                      <p key={j}>{p}</p>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
      </TwoCol>
    </Shell>
  );
}
