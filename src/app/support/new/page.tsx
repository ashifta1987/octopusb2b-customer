import { SourcingSteps } from "@/components/SourcingSteps";
import { ProductSummary } from "@/components/catalogue/ProductSummary";
import { requestPreview } from "@/lib/product-previews";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, Card, PageHead, TwoCol } from "@/components/detail";
import { SupportForm } from "../SupportForm";
import { Field, area, field } from "@/components/forms";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { openTicket } from "../actions";
import { TICKET_CATEGORIES, TICKET_PRIORITIES } from "@/lib/tickets";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };

/** Pre-fill from the page that sent the customer here (shipment, quote, trip…). */
function context(sp: Search) {
  if(firstParam(sp.topic)==="shipping-check"){
    const parcel=(firstParam(sp.parcel)??"").slice(0,240).replace(/[\r\n]/g," ");
    return {subject:"Shipping service request",category:"order",body:"Please confirm service availability, final price and any additional fees before booking.\nParcel details: "+parcel+"\nDelivery postcode: "};
  }
  const brand=firstParam(sp.brand);
  if(brand && /^MB-\d+$/.test(brand))return {subject:"Brand project "+brand,body:(firstParam(sp.revision)?"Artwork revision request for ":"Question about ")+brand+"\n\n",category:"sourcing"};
  const sample=firstParam(sp.sample);
  const variant=firstParam(sp.variant);
  if(sample && variant) return {subject:"Dropship sample · "+(firstParam(sp.item)||sample).slice(0,80),body:["Please confirm price and delivery before placing this sample order.","Product "+sample,"Variant "+variant,"Quantity "+firstParam(sp.qty),"Destination "+firstParam(sp.market)+(firstParam(sp.postcode)?" · postcode "+firstParam(sp.postcode):""),"Service "+firstParam(sp.method),"Duties "+firstParam(sp.terms),...(firstParam(sp.price)?["Live quoted price "+firstParam(sp.price)]:[])].join("\n"),category:"dropship"};
  if(sample) return {subject:"Sample request · "+(firstParam(sp.item)||sample).slice(0,70),body:"Please confirm sample cost, availability and shipping before placing an order.\nProduct ID: "+sample+"\nQuantity: 1\nDestination: ", category:"sourcing"};
  const document=firstParam(sp.document);
  if(document) return {subject:"PDF request · "+document,body:"Please send me an authorized PDF copy of "+document+".",category:"payment"};
  const payment=firstParam(sp.payment);
  if(payment) return {subject:"Payment instructions · "+payment,body:"Please confirm the amount due and payment instructions for order "+payment+".",category:"payment"};
  const job=firstParam(sp.push);
  if(job) return {subject:"Review failed product push",body:"Please help resolve product push "+job+".",category:"dropship"};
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
  const topic = firstParam(sp.topic);
  const service = new Map([
    ["qc","Pre-shipment inspection"],["factory-audit","Factory audit"],
    ["certification","Product certification review"],["pool","Group order request"],
  ]).get(topic ?? "");
  if (service) {
    const product=(firstParam(sp.product)??"").slice(0,60);
    const body=[service,product && "Product reference: "+product,"Product and quantity: ","Destination: ","Requirements: "].filter(Boolean).join("\n");
    return {subject:service,body,category:"sourcing"};
  }
  if (topic === "pricing") return {subject:"Pricing rule change",body:"Store address:\nRequested pricing changes:\n",category:"dropship"};
  if (topic === "channel") return { subject: "Connect a sales channel", body: "Store address:\n\n", category: "dropship" };
  if (topic === "close") return { subject: "Help with account closure", body: "Please explain what I need to complete before closing my account.", category: "general" };
  if (topic === "refund") return { subject: "Refund enquiry", body: "Order or invoice reference: ", category: "payment" };
  if (topic === "terms") return { subject: "Question about the terms", body: "", category: "general" };
  return { subject: "", body: "", category: "general" };
}

export default async function NewTicketPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const { user, orgIds, supabase } = await getViewer();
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
  const paymentRequest = Boolean(firstParam(sp.payment)) && pre.category === "payment" && !firstParam(sp.document);
  const product = await requestPreview(supabase, firstParam(sp.sample) || firstParam(sp.product));

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead sourcing={paymentRequest} title={paymentRequest ? "Request payment instructions" : "New ticket"} actions={<ButtonLink href="/support">Back</ButtonLink>} />
      {paymentRequest && <>
        <SourcingSteps current="Payment" />
        <p className="mb-4 text-sm">This sends a support request. No payment will be taken. Leave card and bank details out of your message.</p>
      </>}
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
          {product && <div className="mb-3"><ProductSummary {...product} /></div>}
          {firstParam(sp.sample) && <p className="mb-3 rounded border border-blue-200 bg-blue-50 p-3 text-sm">Request sample pricing and delivery. No order is placed or charged here.</p>}
              <SupportForm action={openTicket} submit={firstParam(sp.sample) ? "Send sample request" : "Open ticket"}>
            <div className="grid max-w-[760px] grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <Field label="Subject">
                  <input name="subject" maxLength={200} required defaultValue={pre.subject} className={field} />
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
              <div className="sm:col-span-2">
                <Field label="What happened" help="Include the reference, impact and outcome you need.">
                  <textarea name="body" maxLength={8000} required rows={6} defaultValue={pre.body} className={area} />
                </Field>
              </div>
            </div>
            <label className="mt-3 block text-sm font-semibold">Attachment (optional)
              <input className="mt-2 block w-full rounded border p-2" type="file" name="attachment" accept="application/pdf,image/jpeg,image/png"/>
              <span className="text-xs font-normal text-slate-600">One PDF, JPEG or PNG up to 2 MB. Remove private payment details before uploading.</span></label>
          </SupportForm>
        </Card>
      </TwoCol>
    </Shell>
  );
}
