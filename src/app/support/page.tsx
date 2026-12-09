import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, EmptyState, FilterTabs, LoadFailed, firstParam, withParams } from "@/components/catalogue/parts";
import { Card, PageHead, Table, TwoCol, formatDate } from "@/components/detail";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { humanise } from "@/lib/status";
import type { Database } from "@/lib/database.types";
import Link from "next/link";

export const dynamic = "force-dynamic";

type Ticket = Pick<Database["public"]["Tables"]["tickets"]["Row"], "id" | "code" | "subject" | "status" | "category" | "priority" | "created_at" | "updated_at">;
type Search = { [key: string]: string | string[] | undefined };

const GROUPS: Record<string, string[]> = {
  open: ["new", "open", "waiting_internal"],
  you: ["waiting_customer"],
  closed: ["resolved", "closed"],
};
const TONE: Record<string, "blue" | "amber" | "green" | "grey"> = {
  new: "blue",
  open: "blue",
  waiting_internal: "blue",
  waiting_customer: "amber",
  resolved: "green",
  closed: "grey",
};

export default async function SupportPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const tab = firstParam(sp.tab) ?? "open";
  const { supabase, user, orgIds } = await getViewer();
  const head = (
    <PageHead
      title="Support"
      actions={
        <>
          <ButtonLink href="/help">Help centre</ButtonLink>
          <ButtonLink href="/support/new" primary>
            New ticket
          </ButtonLink>
        </>
      }
    />
  );
  const gate = gateState(user, orgIds, "your support tickets", "Support tickets");
  if (gate) return <Shell>{head}{gate}</Shell>;

  // tickets is org-scoped (BRIEF §3B).
  const { data, error } = await supabase
    .from("tickets")
    .select("id, code, subject, status, category, priority, created_at, updated_at")
    .order("updated_at", { ascending: false })
    .limit(200)
    .returns<Ticket[]>();
  if (error) console.error("[support] tickets failed:", error.message);
  const all = data ?? [];
  const rows = all.filter((t) => GROUPS[tab]?.includes(t.status));

  return (
    <Shell>
      {head}
      <TwoCol
        aside={
          <>
            <Card title="Ask Octo first">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                The assistant answers order status, documents and catalogue questions without a ticket, and hands over to a
                person when it cannot.
              </p>
              <div className="mt-2">
                <ButtonLink href="/octo">Open Octo</ButtonLink>
              </div>
            </Card>
            <Card title="Common questions">
              <ul className="space-y-1.5 text-[13px]">
                {[
                  ["Why is the price a starting price?", "/help#prices"],
                  ["What if I need fewer than the MOQ?", "/help#moq"],
                  ["How are duties handled under DDP?", "/help#duties"],
                  ["Can I withdraw my wallet balance?", "/help#wallet"],
                ].map(([q, h]) => (
                  <li key={h}>
                    <Link href={h} className="text-primary">
                      {q}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </>
        }
      >
        <section>
          <FilterTabs
            tabs={[
              { key: "open", label: "Open" },
              { key: "you", label: "Waiting on you" },
              { key: "closed", label: "Closed" },
            ].map((t) => ({
              label: t.label,
              href: withParams("/support", { tab: t.key }),
              count: all.filter((x) => GROUPS[t.key].includes(x.status)).length,
              on: tab === t.key,
            }))}
          />
          <div className="mt-4">
            {error ? (
              <LoadFailed what="Your tickets" />
            ) : rows.length === 0 ? (
              <EmptyState title="No tickets in this list." action={{ label: "Open a ticket", href: "/support/new" }} />
            ) : (
              <Table caption="Your support tickets" head={[{ label: "Ticket" }, { label: "Subject" }, { label: "About" }, { label: "Priority" }, { label: "Updated" }, { label: "Status" }]}>
                {rows.map((t) => (
                  <tr key={t.id}>
                    <td className="font-mono text-[12px] font-semibold text-heading">{t.code}</td>
                    <td className="max-w-[320px] truncate">{t.subject}</td>
                    <td>{humanise(t.category)}</td>
                    <td>{humanise(t.priority)}</td>
                    <td>{formatDate(t.updated_at) ?? "—"}</td>
                    <td>
                      <Chip tone={TONE[t.status] ?? "grey"}>{humanise(t.status)}</Chip>
                    </td>
                  </tr>
                ))}
              </Table>
            )}
            <p className="mt-2 text-[12px] text-[#6B7280]">
              Replies to a ticket arrive by email for now; a conversation view is not built yet.
            </p>
          </div>
        </section>
      </TwoCol>
    </Shell>
  );
}
