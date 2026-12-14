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



import { isObj } from "@/lib/untyped";
import type { Json } from "@/lib/database.types";

export const dynamic = "force-dynamic";

function when(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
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

  const readScans = supabase.rpc.bind(supabase) as unknown as (
    name: "my_shipment_tracking", args: { p_shipment: string }
  ) => PromiseLike<{data: Json | null; error: unknown}>;
  const [scans, docs, orders] = await Promise.all([
    readScans("my_shipment_tracking", { p_shipment: s.id }),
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
  const timeline = Array.isArray(scans.data) ? scans.data.filter(isObj).map(scan => ({
    title: typeof scan.description === "string" ? scan.description : "Shipment update",
    when: typeof scan.occurred_at === "string" ? scan.occurred_at : null,
  })) : [];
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

      <div className="mt-4 grid workspace-split gap-4">
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <Facts
              cols={4}
              rows={[
                { label: "Estimated arrival", value: formatDate(s.eta) },
                { label: "Last update", value: s.last_event_at ? when(s.last_event_at) : null },
                { label: "Parcels", value: s.parcels != null ? s.parcels.toLocaleString() : null },
                { label: "Weight", value: s.weight_kg != null ? `${s.weight_kg.toLocaleString()} kg` : null },
              ]}
            />
          </Card>

          <Card title="Tracking">
            {scans.error || !Array.isArray(scans.data) ? (
              <p role="alert" className="text-sm text-amber-900">Tracking history is unavailable. Refresh the page to try again.</p>
            ) : timeline.length === 0 ? (
              <Muted>No scans recorded yet. Updates will appear here after the first scan.</Muted>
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
