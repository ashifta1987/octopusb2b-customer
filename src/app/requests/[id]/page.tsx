import Link from "next/link";
import { notFound } from "next/navigation";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, LoadFailed, withParams } from "@/components/catalogue/parts";
import { Breadcrumb, Card, Facts, PageHead, formatDate } from "@/components/detail";
import { ActionForm, Field, area } from "@/components/forms";
import { gateState } from "@/components/states";
import { refColumn } from "@/lib/record-ref";
import { humanise, money, rfqStatus } from "@/lib/status";
import { RFQ_COLUMNS, type RfqRow } from "@/lib/types";
import { getViewer } from "@/lib/viewer";
import { replyToRequest } from "./actions";

export const dynamic = "force-dynamic";

type Service = { id: string; code: string; service_code: string; status: string; created_at: string };
type Message = { id: string; from_staff: boolean; body: string; created_at: string };

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "Quote requests", href: "/requests" }, { label: "Request" }];
  const gate = gateState(user, orgIds, "this request", "Requests");
  if (gate) return <Shell><Breadcrumb items={crumbs} /><PageHead title="Request" />{gate}</Shell>;

  const column = refColumn(id, "code");
  const { data: rfq, error } = await supabase
    .from("rfqs").select(RFQ_COLUMNS).eq(column, id).in("org_id", orgIds).maybeSingle().returns<RfqRow | null>();
  // Paid services share the same message thread and the same links in our notifications.
  const service = rfq || error ? null : await supabase
    .from("service_requests").select("id, code, service_code, status, created_at")
    .eq(column, id).in("org_id", orgIds).maybeSingle().returns<Service | null>();
  if (error || service?.error) {
    console.error("[request] lookup failed:", (error ?? service?.error)?.message);
    return <Shell><Breadcrumb items={crumbs} /><PageHead title="Request" /><LoadFailed what="This request" /></Shell>;
  }
  const record = rfq ?? service?.data;
  if (!record) notFound();

  const messages = await supabase
    .from("request_messages").select("id, from_staff, body, created_at")
    .eq(rfq ? "rfq_id" : "service_request_id", record.id)
    .order("created_at").returns<Message[]>();
  if (messages.error) console.error("[request] messages failed:", messages.error.message);

  const status = rfq ? rfqStatus(rfq.status) : { label: humanise(record.status), tone: "blue" as const };
  return (
    <Shell>
      <Breadcrumb items={[crumbs[0], { label: record.code }]} />
      <PageHead
        title={record.code}
        chips={<Chip tone={status.tone}>{status.label}</Chip>}
        actions={rfq && <ButtonLink href={withParams("/quotes", { rfq: rfq.code })} primary={rfq.status === "quoted"}>View quotes</ButtonLink>}
      />
      <div className="mt-4 flex max-w-[860px] flex-col gap-4">
        <Card title={rfq ? rfq.title : humanise(service!.data!.service_code)}>
          <Facts
            cols={rfq ? 4 : 1}
            rows={rfq ? [
              { label: "Quantity", value: `${rfq.quantity.toLocaleString()} ${rfq.unit ?? "pcs"}` },
              { label: "Target price", value: rfq.target_price_cents == null ? null : money(rfq.target_price_cents, rfq.currency) },
              { label: "Needed by", value: formatDate(rfq.needed_by) },
              { label: "Sent", value: formatDate(rfq.created_at) },
            ] : [{ label: "Sent", value: formatDate(record.created_at) }]}
          />
        </Card>
        <Card title="Messages">
          {messages.error ? <LoadFailed what="Messages" /> : !messages.data?.length ? (
            <p className="text-[13px] text-slate-600">No messages yet. If we have a question, it will appear here.</p>
          ) : (
            <ol className="space-y-3">
              {messages.data.map((m) => (
                <li key={m.id} className={`rounded-md border p-3 text-sm ${m.from_staff ? "border-blue-200 bg-blue-50" : "border-line bg-white"}`}>
                  <strong>{m.from_staff ? "Octopus sourcing" : "Your team"}</strong>{" "}
                  <time dateTime={m.created_at} className="text-xs text-slate-600">{new Date(m.created_at).toUTCString()}</time>
                  <p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p>
                </li>
              ))}
            </ol>
          )}
          {!messages.error && (
            <ActionForm key={messages.data?.length} className="mt-4" action={replyToRequest.bind(null, rfq ? "rfq" : "service", record.id)} submit="Send message">
              <Field label="Reply or ask a question">
                <textarea name="body" rows={4} maxLength={4000} required className={area} />
              </Field>
            </ActionForm>
          )}
        </Card>
        <Link href="/requests" className="text-sm font-semibold text-primary">Back to all requests</Link>
      </div>
    </Shell>
  );
}
