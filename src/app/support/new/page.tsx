import { Shell } from "@/components/shell/Shell";
import { ButtonLink, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, Card, PageHead, TwoCol } from "@/components/detail";
import { ActionForm, Field, area, field } from "@/components/forms";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { openTicket } from "../actions";
import { TICKET_CATEGORIES, TICKET_PRIORITIES } from "@/lib/tickets";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };

/** Pre-fill from the page that sent the customer here (shipment, quote, trip…). */
function context(sp: Search) {
  const pairs: [string, string][] = [
    ["shipment", "Shipment"],
    ["quote", "Quote"],
    ["trip", "Trip"],
    ["store_order", "Store order"],
  ];
  for (const [k, label] of pairs) {
    const v = firstParam(sp[k]);
    if (v) return { subject: `${label} ${v}`, body: `About ${label.toLowerCase()} ${v}:\n\n`, category: k === "quote" ? "sourcing" : "order" };
  }
  // Sent here by the dropship catalogue when a price or a stock figure is not
  // published, so the ticket says which product without the buyer retyping it.
  const dsProduct = firstParam(sp.dropship_product);
  if (dsProduct)
    return {
      subject: "Dropship product — pricing and availability",
      body: `About dropship product ${dsProduct}:\n\nWhat I need (price, freight, or when it is back in stock):\n\n`,
      category: "dropship",
    };

  const topic = firstParam(sp.topic);
  if (topic === "channel") return { subject: "Connect a sales channel", body: "Store address:\n\n", category: "dropship" };
  if (topic === "terms") return { subject: "Question about the terms", body: "", category: "general" };
  return { subject: "", body: "", category: "general" };
}

export default async function NewTicketPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const { user, orgIds } = await getViewer();
  const crumbs = [{ label: "Support", href: "/support" }, { label: "New ticket" }];
  const gate = gateState(user, orgIds, "the support form", "Support tickets");
  if (gate)
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="New ticket" />
        {gate}
      </Shell>
    );
  const pre = context(sp);

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead title="New ticket" actions={<ButtonLink href="/support">Back</ButtonLink>} />
      <TwoCol
        aside={
          <Card title="Before you open a ticket">
            <p className="text-[12px] leading-5 text-[#6B7280]">
              Order status, invoices and shipping documents are on the order itself, and the common questions are
              answered in Help.
            </p>
            <div className="mt-2 flex gap-2">
              <ButtonLink href="/orders">My orders</ButtonLink>
              <ButtonLink href="/help">Help</ButtonLink>
            </div>
          </Card>
        }
      >
        <Card>
          <ActionForm action={openTicket} submit="Open ticket">
            <div className="grid max-w-[760px] grid-cols-2 gap-3">
              <div className="col-span-2">
                <Field label="Subject">
                  <input name="subject" required defaultValue={pre.subject} className={field} />
                </Field>
              </div>
              <Field label="About">
                <select name="category" defaultValue={pre.category} className={field}>
                  {TICKET_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="How urgent" help="Sets the response time">
                <select name="priority" defaultValue="normal" className={field}>
                  {TICKET_PRIORITIES.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label} ({p.sla})
                    </option>
                  ))}
                </select>
              </Field>
              <div className="col-span-2">
                <Field label="What happened">
                  <textarea name="body" required rows={6} defaultValue={pre.body} className={area} />
                </Field>
              </div>
            </div>
            <p className="mt-2 text-[12px] text-[#6B7280]">File attachments are not available here yet; a person will ask for them if needed.</p>
          </ActionForm>
        </Card>
      </TwoCol>
    </Shell>
  );
}
