import {SeaFreight} from "@/components/SeaFreight";
import {OrderDelivery} from "@/components/Delivery";
import {deliveryBook,submitDelivery} from "@/lib/delivery.server";
import {readDelivery} from "@/lib/delivery";
import {countryCode} from "@/app/verification/countries";
import { SourcingSteps } from "@/components/SourcingSteps";
import { ProductSummary } from "@/components/catalogue/ProductSummary";
import { requestPreview } from "@/lib/product-previews";
import {PurchaseGate} from "@/components/PurchaseControls";
import {purchase} from "@/lib/purchase";
import { redirect } from "next/navigation";
import { rpc } from "@/lib/rpc";
import { isObj } from "@/lib/untyped";
import { Shell } from "@/components/shell/Shell";
import { Chip, LoadFailed, withParams } from "@/components/catalogue/parts";
import { Breadcrumb, Card, Facts, Muted, Table, formatDate } from "@/components/detail";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { humanise, money, quoteStatus } from "@/lib/status";
import {
  QUOTE_COLUMNS,
  QUOTE_FACTORY_COLUMNS,
  RFQ_COLUMNS,
  type QuoteFactory,
  type QuoteRow,
  type RfqRow,
} from "@/lib/types";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeclineForm } from "./client";

export const dynamic = "force-dynamic";

async function review(id:string) {
  const {supabase,user,orgIds}=await getViewer();
  if(!user) return null;
  const {data:q}=await supabase.from("quotes").select("id,rfq_id,code,status,valid_until,unit_price_cents,quantity,shipping_cents,currency").eq("id",id).maybeSingle().returns<Pick<QuoteRow,"id"|"rfq_id"|"code"|"status"|"valid_until"|"unit_price_cents"|"quantity"|"shipping_cents"|"currency">|null>();
  if(!q || !["sent","viewed"].includes(q.status) || !q.valid_until || !(Date.parse(q.valid_until)>Date.now()) || q.shipping_cents==null) return null;
  const [r,terms,entity,pct]=await Promise.all([
    supabase.from("rfqs").select("org_id,destination_country,destination_city").eq("id",q.rfq_id).maybeSingle().returns<{org_id:string;destination_country:string|null;destination_city:string|null}|null>(),
    supabase.from("terms_versions").select("id,version").eq("kind","general").eq("status","published").order("published_at",{ascending:false}).limit(1).maybeSingle().returns<{id:string;version:string}|null>(),
    rpc(supabase,"current_legal_entity_id",{p_at:new Date().toISOString()}),
    rpc(supabase,"setting",{p_key:"deposit_pct"})
  ]);
  const org=r.data?.org_id;
  if(!org || !orgIds.includes(org) || !terms.data || !entity.data || pct.error) return null;
  const rate=Number(pct.data ?? 30);
  const subtotal=q.quantity*q.unit_price_cents+q.shipping_cents;
  if(!Number.isSafeInteger(subtotal) || subtotal<0 || !Number.isInteger(rate) || rate<0 || rate>100) return null;
  const vat=await rpc(supabase,"compute_uae_vat",{p_entity:entity.data,p_org:org,p_subtotal_cents:subtotal});
  const tax=vat.data?.[0];
  if(!tax || !Number.isSafeInteger(tax.total_cents) || tax.total_cents!==subtotal+tax.vat_cents) return null;
  const {data:auth}=await purchase(supabase,"check",{quote:id});
  if(!auth || auth.total!==tax.total_cents || auth.currency!==q.currency || auth.terms!==terms.data.id || auth.vat!==tax.vat_cents || auth.rate!==rate)return null;
  return {auth,id,org,destination:r.data?.destination_country??"",city:r.data?.destination_city?.trim()??"",code:q.code,terms:terms.data,rate,entity:entity.data,qty:q.quantity,unit:q.unit_price_cents,shipping:q.shipping_cents,currency:q.currency,total:tax.total_cents,vat:tax.vat_cents,deposit:Math.round(tax.total_cents*rate/100)};
}

async function accept(id:string, snapshot:string, form:FormData) {
  "use server";
  const current=await review(id);
  if(!current) redirect("/quotes?review=expired");
  const back="/quotes/"+encodeURIComponent(current.code)+"?review=changed";
  if(snapshot!==JSON.stringify(current)) redirect(back);
  const {supabase}=await getViewer();
  const input={quote:id,terms:current.terms.id,stamp:current.auth.stamp,pending:current.auth.pending};
  if(!current.auth.direct){
    if(current.auth.pending || form.get("request")!=="yes")redirect(back);
    const requested=await purchase(supabase,"request",input);
    if(requested.error || !requested.data?.ok)redirect(back);
    redirect("/orders/approvals?requested=1");
  }
  if(form.get("agree")!=="yes") redirect(back);
  const address=readDelivery(form);
  if(!address || address.country!==countryCode(current.destination) ||
    (current.city && current.city.toLowerCase()!==address.city.trim().toLowerCase())) redirect(back);
  const {data,error}=await submitDelivery("order",{...input,confirmed:"yes",destination:current.destination},address);
  if(error || !isObj(data) || typeof data.order_code!=="string") redirect(back);
  redirect("/orders/"+encodeURIComponent(data.order_code));
}

export default async function QuotePage({ params,searchParams }: { params: Promise<{ code: string }>; searchParams:Promise<{review?:string}> }) {
  const notice=(await searchParams).review;
  const { code } = await params;
  const quoteCode = code;
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "Quotes", href: "/quotes" }, { label: quoteCode }];

  if (!user || orgIds.length === 0) {
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <h1 className="text-[19px] leading-7 font-bold text-heading">{quoteCode}</h1>
        {!user ? <SignInState what="this quote" /> : <NoCompanyState what="Quotes" />}
      </Shell>
    );
  }

  // Org-scoped: another organisation's quote code returns no row → 404.
  const { data: quote, error } = await supabase
    .from("quotes")
    .select(QUOTE_COLUMNS)
    .eq("code", quoteCode)
    .maybeSingle()
    .returns<QuoteRow | null>();
  if (error) {
    console.error("[quote] quotes query failed:", error.message);
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <h1 className="text-[19px] leading-7 font-bold text-heading">{quoteCode}</h1>
        <LoadFailed what="This quote" />
      </Shell>
    );
  }
  if (!quote) notFound();

  const [rfq, siblings] = await Promise.all([
    supabase.from("rfqs").select(RFQ_COLUMNS).eq("id", quote.rfq_id).maybeSingle().returns<RfqRow | null>(),
    supabase
      .from("quotes")
      .select(QUOTE_COLUMNS)
      .eq("rfq_id", quote.rfq_id)
      .order("unit_price_cents", { ascending: true })
      .returns<QuoteRow[]>(),
  ]);
  if (rfq.error) console.error("[quote] rfq query failed:", rfq.error.message);
  if (siblings.error) console.error("[quote] sibling quotes failed:", siblings.error.message);

  const options = siblings.data && siblings.data.length > 0 ? siblings.data : [quote];
  const factories = await supabase
    .from("quote_factory")
    .select(QUOTE_FACTORY_COLUMNS)
    .in("quote_id", options.map((o) => o.id))
    .returns<QuoteFactory[]>();
  if (factories.error) console.error("[quote] quote_factory failed:", factories.error.message);
  const factoryBy = new Map((factories.data ?? []).map((f) => [f.quote_id, f]));

  const st = quoteStatus(quote.status, quote.valid_until);
  const awaiting = st.group === "awaiting";
  const goods = quote.unit_price_cents * quote.quantity;
  const [productPreview,preview,placed]=await Promise.all([
    requestPreview(supabase, rfq.data?.product_id ?? undefined),
    awaiting ? review(quote.id) : null,
    supabase.from("orders").select("code,status,created_at").eq("quote_id",quote.id).order("created_at",{ascending:false}).returns<{code:string;status:string;created_at:string}[]>()
  ]);
  const target = rfq.data?.target_price_cents ?? null;
  const unit = rfq.data?.unit ?? "pcs";

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <div data-catalogue-title="sourcing" className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">{quote.code}</h1>
        <Chip tone={st.tone}>{st.label}</Chip>
        <Chip tone="grey">
          {st.group === "expired" ? "Expired" : "Expires"} {formatDate(quote.valid_until)}
        </Chip>
      </div>

      <SourcingSteps current="Quote" />
      <div className="mt-4 grid workspace-split gap-4">
        <div className="flex min-w-0 flex-col gap-4">
          <Card title="Quotation progress">
            <p className="text-sm">{quote.code} · {st.label} · Valid until {formatDate(quote.valid_until)??"Not specified"}</p>
            {placed.error ? <p role="alert">Linked orders could not be loaded.</p> : placed.data?.map(o=><Link className="mt-2 block text-sm font-semibold text-primary underline" href={"/orders/"+encodeURIComponent(o.code)} key={o.code}>{o.code} · {humanise(o.status)} · {formatDate(o.created_at)}</Link>)}
            {awaiting && <Link className="mt-2 block text-sm font-semibold text-primary underline" href="/orders/approvals">Purchase approvals and limits</Link>}
          </Card>
          <Card title="What Octopus negotiated">
            <p className="mb-3 text-[12px] text-[#6B7280]">
              {options.length === 1 ? "One factory" : `${options.length} factories`} quoted
              {target != null ? ` against your target of ${money(target, quote.currency)} / ${unit.replace(/s$/, "")}` : ""}.
              Factory names are released when you place the order.
            </p>
            <Table
              caption="Factory options"
              head={[{ label: "Option" }, { label: "Unit", align: "right" }, { label: "Lead time" }, { label: "Notes" }, { label: "" }]}
            >
              {options.map((o, i) => {
                const f = factoryBy.get(o.id);
                const mine = o.id === quote.id;
                return (
                  <tr key={o.id} className={mine ? "bg-[#F5F9FF]" : ""}>
                    <td className="font-semibold text-heading">
                      {String.fromCharCode(65 + i)} · {[f?.province, f?.country].filter(Boolean).join(", ") || "China"}
                    </td>
                    <td className="text-right tabular-nums">{money(o.unit_price_cents, o.currency)}</td>
                    <td>{o.lead_time_days ? `${o.lead_time_days} days` : "—"}</td>
                    <td className="max-w-[260px] text-[12px] text-[#6B7280]">{o.notes ?? "—"}</td>
                    <td className="text-right">
                      {mine ? (
                        <Chip tone="blue">This quote</Chip>
                      ) : (
                        <Link href={`/quotes/${encodeURIComponent(o.code)}`} className="text-[12px] font-semibold text-primary">
                          Open
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </Table>
          </Card>

          <Card title="Quoted line">
            <Table
              caption="Quoted lines"
              head={[{ label: "Item" }, { label: "Qty", align: "right" }, { label: "Unit", align: "right" }, { label: "Amount", align: "right" }]}
            >
              <tr>
                <td className="font-semibold text-heading"><div className="min-w-44"><ProductSummary compact title={rfq.data?.title ?? "Goods"} image={productPreview?.image} description={productPreview?.description} /></div></td>
                <td className="text-right tabular-nums">
                  {quote.quantity.toLocaleString()} {unit}
                </td>
                <td className="text-right tabular-nums">{money(quote.unit_price_cents, quote.currency)}</td>
                <td className="text-right font-semibold text-heading tabular-nums">{money(goods, quote.currency)}</td>
              </tr>
            </Table>
            <p className="mt-2 text-[12px] text-[#6B7280]">
              {quote.shipping_cents > 0
                ? `Shipping quoted at ${money(quote.shipping_cents, quote.currency)}.`
                : "No separate freight amount is listed. Check the agreed delivery terms for what is included."}{" "}
              A sea freight request leaves these amounts and terms unchanged.
            </p>
          </Card>


        </div>

        <div className="flex flex-col gap-4">
          {awaiting && !placed.error && !placed.data?.length && <SeaFreight kind="quote" code={quote.code} stage="estimate"/>}
          {awaiting && <Card title="Order review">
            {notice && <p role="alert" className="mb-3 text-red-800">The action could not be confirmed. Check Orders and Approvals. If a pending quote changed, the owner must decline the old request before resubmission.</p>}
            {preview ? <>
              <dl className="space-y-2 rounded-card bg-navy p-4 text-sm tabular-nums text-white">
                {([["Goods",goods],["Shipping",preview.shipping],["VAT",preview.vat],["Total",preview.total],["Deposit ("+preview.rate+"%)",preview.deposit],["Remaining balance",preview.total-preview.deposit]] as const).map(([key,cents])=>
                  <div className={`flex flex-wrap justify-between gap-2 ${key === "Total" ? "border-t border-white/30 pt-3 text-base font-bold" : ""}`} key={key}><dt>{key}</dt><dd className="font-semibold">{key==="Shipping" && !cents ? "No separate amount" : money(cents,preview.currency)}</dd></div>)}
              </dl>
              <PurchaseGate kind="sourcing" id={quote.id}/>
              {!preview.auth.direct ? preview.auth.pending ? <Link className="mt-3 block text-primary" href="/orders/approvals">Awaiting owner review · View approvals</Link> :
              <form data-kyc="order" action={accept.bind(null,quote.id,JSON.stringify(preview))} className="mt-4 space-y-3 text-sm">
                <p>Owner authorization is required for this purchase. Sending a request creates no order or charge.</p>
                <button name="request" value="yes" className="w-full rounded-button bg-primary p-3 hover:bg-primary-hover font-semibold text-white">Request owner approval</button>
              </form> :
              <form data-kyc="order" action={accept.bind(null,quote.id,JSON.stringify(preview))} className="mt-4 space-y-3 text-sm">
                <p>Accepting creates an order and a proforma invoice. It closes other offers for this request. No payment is taken here.</p>
                <Link className="block text-primary underline" href={withParams("/support/new",{quote:quote.code})}>Request a different freight destination</Link>
                {countryCode(preview.destination) ? <OrderDelivery key={preview.id} book={await deliveryBook(preview.org)} country={countryCode(preview.destination)} city={preview.city}>
                <label className="block"><input required type="checkbox" name="agree" value="yes"/> I am authorized to order and accept the <Link className="text-primary underline" target="_blank" href={"/terms?kind=general&v="+encodeURIComponent(preview.terms.version)}>terms (v{preview.terms.version})</Link>.</label>
                <button className="w-full rounded-button bg-primary p-3 hover:bg-primary-hover font-semibold text-white">{preview.auth.pending?"Approve request and create order":"Accept and create order"}</button>
                </OrderDelivery> : <p>Ask for a confirmed freight destination before ordering.</p>}
              </form>}
            </> : <p className="text-sm">The final amount or terms could not be confirmed. <Link className="text-primary" href={withParams("/support/new",{quote:quote.code})}>Request a quote review</Link></p>}
          </Card>}

          {awaiting && (
            <Card title="Decline this quote">
              <p className="mb-3 text-[12px] text-[#6B7280]">
                This closes your request and releases the factory. If you reopen it, the factory will quote again and the price may change.
              </p>
              <DeclineForm quoteId={quote.id} code={quote.code} />
            </Card>
          )}
          <Card title="Terms">
            <Facts
              cols={1}
              rows={[
                { label: "Incoterm", value: quote.incoterm ? `${quote.incoterm} · Incoterms 2020` : null },
                { label: "Lead time", value: quote.lead_time_days ? `About ${quote.lead_time_days} days from advance` : null },
                { label: "Minimum order", value: quote.moq != null ? `${quote.moq.toLocaleString()} ${unit}` : null },
                { label: "Valid until", value: formatDate(quote.valid_until) },
                {
                  label: "From",
                  value: rfq.data ? (
                    <Link href={withParams("/quotes", { rfq: rfq.data.code })} className="text-primary">
                      {rfq.data.code}
                    </Link>
                  ) : null,
                },
              ]}
            />
          </Card>

          {awaiting && (
            <Card title="Counter-offer">
              {/* STUB: no counter-offer function exists. See GAPS.md. */}
              <Muted>
                Counter-offers are not available online yet. Reply through{" "}
                <Link href={withParams("/support/new", { quote: quote.code })} className="font-semibold text-primary">
                  Support
                </Link>{" "}
                and your sourcing manager will take it to the factory.
              </Muted>
            </Card>
          )}
        </div>
      </div>
    </Shell>
  );
}
