import { FreightCalculator } from "./freight-calculator";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip, EmptyState, FilterTabs, LoadFailed, firstParam, withParams } from "@/components/catalogue/parts";
import { Table, formatDate } from "@/components/detail";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { orderRefs } from "@/lib/orders";
import { SHIPMENT_GROUPS, humanise, shipmentStatus, shipmentStatusesFor } from "@/lib/status";
import { SHIPMENT_COLUMNS, type ShipmentRow } from "@/lib/types";
import type { Database } from "@/lib/database.types";
import Link from "next/link";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };
type ShipmentStatus = Database["public"]["Enums"]["shipment_status"];

export default async function ShipmentsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const group = firstParam(sp.status) ?? "";
  const { supabase, user, orgIds } = await getViewer();

  return (
    <Shell>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">My shipments</h1>
        <div className="grow" />
        <ButtonLink href="/requests?path=shipment">Shipment requests</ButtonLink>
        <ButtonLink href="/warehouse/shipment" primary>Request shipment</ButtonLink>
        <ButtonLink href="/documents">Documents</ButtonLink>
      </div>
      <p className="mt-1 text-[13px] text-[#6B7280]">
        Every shipment from a sourcing order, a dropship batch or your 3PL stock. Duty on DDP routes is paid by the
        shipping partner inside the shipping price.
      </p>

      {!user ? (
        <SignInState what="your shipments" />
      ) : orgIds.length === 0 ? (
        <NoCompanyState what="Shipments" />
      ) : (
        <><FreightCalculator scope={orgIds.length===1 ? user.id+":"+orgIds[0] : ""} /><List supabase={supabase} group={group} /></>
      )}
    </Shell>
  );
}

async function List({
  supabase,
  group,
}: {
  supabase: Awaited<ReturnType<typeof getViewer>>["supabase"];
  group: string;
}) {
  // Org-scoped: RLS returns only this user's organisations' shipments.
  const statusesQuery = supabase.from("shipments").select("status").returns<{ status: ShipmentStatus }[]>();

  let list = supabase
    .from("shipments")
    .select(SHIPMENT_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(100);
  const inGroup = group ? (shipmentStatusesFor(group) as ShipmentStatus[]) : [];
  if (inGroup.length) list = list.in("status", inGroup);

  const [statuses, res] = await Promise.all([statusesQuery, list.returns<ShipmentRow[]>()]);
  if (statuses.error) console.error("[shipments] status counts failed:", statuses.error.message);
  if (res.error) {
    console.error("[shipments] shipments query failed:", res.error.message);
    return <LoadFailed what="Your shipments" />;
  }

  const counts = new Map<string, number>();
  for (const r of statuses.data ?? []) {
    const g = shipmentStatus(r.status).group;
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  const rows = res.data ?? [];
  const orders = await orderRefs(supabase, rows.map((r) => r.order_id), "shipments");

  return (
    <>
      <FilterTabs
        tabs={[
          { label: "All", href: "/shipments", count: statuses.data?.length ?? 0, on: !group },
          ...SHIPMENT_GROUPS.map((g) => ({
            label: g.label,
            href: withParams("/shipments", { status: g.key }),
            count: counts.get(g.key) ?? 0,
            on: group === g.key,
          })),
        ]}
      />
      <div className="mt-4">
        {rows.length === 0 ? (
          <EmptyState
            title={group ? "No shipments match this filter." : "No shipments yet."}
            body="A shipment appears here as soon as an order is booked with a carrier."
            action={group ? { label: "Show all shipments", href: "/shipments" } : { label: "Browse the catalogue", href: "/sourcing" }}
          />
        ) : (
          <Table
            caption="Your shipments"
            head={[
              { label: "Shipment" },
              { label: "Service" },
              { label: "Status" },
              { label: "Arriving" },
              { label: "Order" },
              { label: "", align: "right" },
            ]}
          >
            {rows.map((s) => {
              const st = shipmentStatus(s.status);
              const order = s.order_id ? orders.get(s.order_id) : undefined;
              return (
                <tr key={s.id}>
                  <td>
                    <Link href={`/shipments/${encodeURIComponent(s.code)}`} className="font-semibold text-primary">
                      {s.code}
                    </Link>
                  </td>
                  <td>{s.service_code ? humanise(s.service_code) : "—"}</td>
                  <td>
                    <Chip tone={st.tone}>{st.label}</Chip>
                  </td>
                  <td>{formatDate(s.eta) ?? "—"}</td>
                  <td>
                    {order ? (
                      <Link href={`/orders/${encodeURIComponent(order.code)}`} className="text-primary">
                        {order.code}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="text-right">
                    <Link href={`/shipments/${encodeURIComponent(s.code)}`} className="font-semibold text-primary">
                      Track
                    </Link>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </div>
    </>
  );
}
