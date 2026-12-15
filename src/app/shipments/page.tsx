import { rpc } from "@/lib/rpc";
import { readDropshipProduct } from "@/lib/dropship";
import { FreightCalculator, type SavedParcel } from "./freight-calculator";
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

  const product = firstParam(sp.product) ?? "";
  const market = firstParam(sp.market) ?? "";
  const country = firstParam(sp.country) ?? "";
  let initial: SavedParcel | undefined;
  if (user && orgIds.length && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(product)
      && /^[A-Z]{2}$/.test(market) && /^[A-Z]{2}$/.test(country)) {
    const {data} = await rpc(supabase, "get_dropship_product", {p_country:market,p_product_id:product});
    const p = readDropshipProduct(data);
    if (p) {
      type Box = { dimensions_cm?: Record<string,number> };
      const raw = data as unknown as Box & {product?:Box};
      const dims = raw.product?.dimensions_cm ?? raw.dimensions_cm;
      const box = ["l","w","h"].map(k=>{
        const n = Math.ceil(Number(dims?.[k]));
        return n > 0 && n <= 300 ? n : 0;
      });
      initial = {
        title:p.title ?? "Dropship product", country, box,
        grams:p.weightG && p.weightG > 0 ? p.weightG : 0,
        kind:p.hasMagnet || p.hasPowder || (p.hasLiquid && p.hasBattery) ? 4 : p.hasBattery ? 1 : p.hasLiquid ? 2 : 0
      };
    }
  }

  return (
    <Shell>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">My shipments</h1>
        <div className="grow" />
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
        <>{product && !initial && <p role="alert">Product details unavailable. Enter parcel details manually.</p>}<FreightCalculator key={product+JSON.stringify(initial)} initial={initial} /><List supabase={supabase} group={group} /></>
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
            title={group ? "No shipments in this state." : "No shipments yet."}
            body="A shipment appears here as soon as an order is booked with a carrier."
            action={group ? { label: "Show all shipments", href: "/shipments" } : { label: "Browse the catalogue", href: "/products" }}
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
