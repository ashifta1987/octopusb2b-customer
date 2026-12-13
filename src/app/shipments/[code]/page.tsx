import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, LoadFailed, withParams } from "@/components/catalogue/parts";
import { Breadcrumb, Card, Facts, Muted, formatDate } from "@/components/detail";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { orderRefs } from "@/lib/orders";
import { humanise, shipmentStatus } from "@/lib/status";
import { DOCUMENT_COLUMNS, SHIPMENT_COLUMNS, type DocumentRow, type ShipmentRow } from "@/lib/types";
import Link from "next/link";
import { notFound } from "next/navigation";
import { trackingPageUrl } from "@/lib/tracking";

export const dynamic = "force-dynamic";

/**
 * A tracking timeline entry.
 *
 * The database shape is confirmed from tracking_events_public(p_shipment),
 * which returns a jsonb array of { status, description, location, occurred_at }
 * — `description` is the customer-safe label, `location` is always null. That
 * function is revoked from the authenticated role by design (migration 279),
 * so nothing populates this list yet; it is kept so the reader can be written
 * straight away once the mother app exposes an org-checked equivalent.
 */
type Event = { when: string | null; title: string };

function when(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default async function ShipmentPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const shipmentCode = decodeURIComponent(code);
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "My shipments", href: "/shipments" }, { label: shipmentCode }];

  if (!user || orgIds.length === 0) {
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <h1 className="text-[19px] leading-7 font-bold text-heading">{shipmentCode}</h1>
        {!user ? <SignInState what="this shipment" /> : <NoCompanyState what="Shipments" />}
      </Shell>
    );
  }

  // Org-scoped: RLS hides other organisations' shipments, so a foreign code is a 404.
  const { data: s, error } = await supabase
    .from("shipments")
    .select(SHIPMENT_COLUMNS)
    .eq("code", shipmentCode)
    .maybeSingle()
    .returns<ShipmentRow | null>();
  if (error) {
    console.error("[shipment] shipments query failed:", error.message);
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <h1 className="text-[19px] leading-7 font-bold text-heading">{shipmentCode}</h1>
        <LoadFailed what="This shipment" />
      </Shell>
    );
  }
  if (!s) notFound();

  const [docs, orders] = await Promise.all([
    s.order_id
      ? supabase
          .from("documents")
          .select(DOCUMENT_COLUMNS)
          .eq("order_id", s.order_id)
          .order("created_at", { ascending: false })
          .returns<DocumentRow[]>()
      : Promise.resolve({ data: [] as DocumentRow[], error: null }),
    orderRefs(supabase, [s.order_id], "shipment"),
  ]);
  if (docs.error) console.error("[shipment] documents query failed:", docs.error.message);

  const st = shipmentStatus(s.status);
  const order = s.order_id ? orders.get(s.order_id) : undefined;
  /* No tracking timeline yet. tracking_events_public() is revoked from the
     authenticated role on purpose (migration 279, "public tracking fail
     closed") and is only reachable from inside other definer functions, and
     the one wrapper that calls it serves the public buyer page keyed by
     tracking_token — not a signed-in merchant's own shipment. Calling it here
     always failed with "permission denied for function". The mother app needs
     a customer-callable reader, org-checked, before this can come back. */
  const timeline: Event[] = [];
  // The white-label page in the admin app carries the full scan history, so
  // until the portal can read events itself, that page is the timeline.
  const trackUrl = trackingPageUrl(s.tracking_token);
  const blReleased = s.bl_release_state === "released" || Boolean(s.bl_released_at);

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">{s.code}</h1>
        <Chip tone={st.tone}>{st.label}</Chip>
        {order?.incoterm && <Chip tone="grey">{order.incoterm}</Chip>}
        <div className="grow" />
        {order && <ButtonLink href={withParams("/documents", { order: order.code })}>Documents</ButtonLink>}
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_320px] gap-4">
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <Facts
              cols={4}
              rows={[
                { label: "Arriving", value: formatDate(s.eta) },
                { label: "Last update", value: s.last_event_at ? when(s.last_event_at) : null },
                { label: "Parcels", value: s.parcels != null ? s.parcels.toLocaleString() : null },
                { label: "Weight", value: s.weight_kg != null ? `${s.weight_kg.toLocaleString()} kg` : null },
              ]}
            />
          </Card>

          <Card title="Tracking">
            <p className="mb-3 text-[12px] text-[#6B7280]">
              Carrier shown as Octopus Logistics. No partner branding appears on this page or in the emails your
              customers get.
            </p>
            {timeline.length === 0 ? (
              trackUrl ? (
                <div className="flex flex-col gap-2">
                  <p className="text-[13px] text-heading">
                    Every scan for this shipment is on its tracking page. It carries your reference and no carrier
                    name, so you can send the link to your own customer.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={trackUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-control bg-primary px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-primary-hover"
                    >
                      Open tracking page
                    </a>
                    <code className="min-w-0 truncate rounded bg-[#F3F4F6] px-2 py-1 text-[11px] text-[#374151]">{trackUrl}</code>
                  </div>
                </div>
              ) : (
                <Muted>
                  No tracking yet. A tracking page appears here once the parcel has a label and its first scan. The status
                  and dates above are current.
                </Muted>
              )
            ) : (
              <ol className="relative ml-1 border-l border-[#C9D6EE]">
                {timeline.map((e, i) => (
                  <li key={i} className="relative pb-4 pl-5 last:pb-0">
                    <span
                      className={`absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full ${i === 0 ? "bg-primary" : "bg-[#9DB4E0]"}`}
                    />
                    <div className="text-[11px] text-[#6B7280]">{when(e.when)}</div>
                    <div className={`text-[13px] text-heading ${i === 0 ? "font-semibold" : ""}`}>{e.title}</div>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card title="Shipment">
            <Facts
              cols={1}
              rows={[
                {
                  label: "Order",
                  value: order ? (
                    <Link href={`/orders/${encodeURIComponent(order.code)}`} className="text-primary">
                      {order.code}
                    </Link>
                  ) : null,
                },
                { label: "Service", value: s.service_code ? humanise(s.service_code) : null },
                { label: "Terms", value: order?.incoterm ? `${order.incoterm} · Incoterms 2020` : null },
                { label: "Tracking number", value: s.tracking_no },
                { label: "Bill of lading", value: blReleased ? `Released ${formatDate(s.bl_released_at) ?? ""}`.trim() : "Not released yet" },
              ]}
            />
          </Card>

          <Card title="Duty and tax">
            <p className="text-[12px] leading-5 text-[#6B7280]">
              Under DDP the duty and import tax are paid by the shipping partner and are inside the shipping price.
              Octopus does not calculate or charge them separately.
            </p>
          </Card>

          <Card title="Documents">
            {docs.data && docs.data.length > 0 ? (
              <ul className="space-y-1.5">
                {docs.data.slice(0, 6).map((d) => (
                  <li key={d.id} className="flex justify-between gap-2 text-[13px]">
                    <span className="text-heading">{humanise(d.doc_type)}</span>
                    <span className="text-[12px] text-[#6B7280]">{d.number}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <Muted>No documents on this order yet. A bill of lading appears only after the balance clears.</Muted>
            )}
          </Card>

          <Card title="Something wrong?">
            <p className="text-[12px] leading-5 text-[#6B7280]">
              Damage, a short count or a late arrival. Raise it here and it reaches the team with the shipment
              attached.
            </p>
            <div className="mt-3">
              <ButtonLink href={withParams("/support/new", { shipment: s.code })}>Report an issue</ButtonLink>
            </div>
          </Card>
        </div>
      </div>
    </Shell>
  );
}
