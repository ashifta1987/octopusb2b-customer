import {progress,TicketTiming} from "./progress";
import { Shell, preloadShell } from "@/components/shell/Shell";
import { ButtonLink, Chip, EmptyState, FilterTabs, Pager, pageParam, LoadFailed, firstParam, withParams } from "@/components/catalogue/parts";
import { Card, PageHead, Table, TwoCol, formatDate } from "@/components/detail";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { humanise } from "@/lib/status";
import type { Database } from "@/lib/database.types";
import Link from "next/link";

export const dynamic = "force-dynamic";

type Ticket = Pick<Database["public"]["Tables"]["tickets"]["Row"], "id" | "code" | "subject" | "status" | "category" | "priority" | "created_at" | "updated_at">;
type Search = { [key: string]: string | string[] | undefined };

const GROUPS: Record<string, Ticket["status"][]> = {
  open: ["reopened", "new", "open", "waiting_internal"],
  you: ["waiting_customer"],
  closed: ["resolved", "closed"],
};
const TONE: Record<string, "blue" | "amber" | "green" | "grey"> = {
  reopened: "blue",
  new: "blue",
  open: "blue",
  waiting_internal: "blue",
  waiting_customer: "amber",
  resolved: "green",
  closed: "grey",
};

export default async function SupportPage({ searchParams }: { searchParams: Promise<Search> }) {
  preloadShell();
  const sp = await searchParams;
  const requested = firstParam(sp.tab) ?? "";
  const tab = ["you","closed"].includes(requested) ? requested : "open";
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
  function readPage(page:number) {
    return supabase.from("tickets")
    .select("id, code, subject, status, category, priority, created_at, updated_at")
    .in("org_id",orgIds).in("status",GROUPS[tab])
    .order("updated_at",{ascending:false}).order("id")
    .range((page-1)*25,page*25-1).returns<Ticket[]>();
  }
  const totals = Promise.all(Object.keys(GROUPS).map(async key => {
    const result = await supabase.from("tickets").select("id",{count:"exact",head:true})
      .in("org_id",orgIds).in("status",GROUPS[key]);
    return {key,count:result.count,error:result.error};
  }));
  const [counts,first]=await Promise.all([totals,pageParam(sp.page)===1?readPage(1):null]);
  const total = (key:string) => counts.find(c=>c.key===key)?.count ?? 0;
  const pages = Math.ceil(total(tab)/25);
  const page = Math.min(pageParam(sp.page),Math.max(1,pages));
  const {data,error} = first??await readPage(page);
  const rows = data ?? [];
  const timing=await progress(supabase,rows.map(t=>t.id));
  if(counts.some(c=>c.error))return <Shell>{head}<LoadFailed what="Ticket counts" /></Shell>;

  return (
    <Shell>
      {head}
      <TwoCol
        aside={
          <>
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
              count: total(t.key),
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
                    <td className="max-w-[320px] break-words"><Link className="font-semibold text-primary" href={"/support/"+t.id}>{t.subject || t.code} →</Link></td>
                    <td>{humanise(t.category)}</td>
                    <td>{humanise(t.priority)}</td>
                    <td>{formatDate(t.updated_at) ?? "—"}</td>
                    <td>
                      <Chip tone={TONE[t.status] ?? "grey"}>{humanise(t.status)}</Chip>
                      <TicketTiming compact p={timing?.[t.id]}/>
                    </td>
                  </tr>
                ))}
              </Table>
            )}
            <p className="mt-2 text-[12px] text-[#6B7280]">
              Select a subject to read messages and reply. {timing===null&&"Ticket timing is temporarily unavailable."}
            </p>
            <Pager page={page} pages={pages} hrefFor={p=>withParams("/support",{tab,page:p})} />
          </div>
        </section>
      </TwoCol>
    </Shell>
  );
}
