import { Shell, preloadShell } from "@/components/shell/Shell";
import { ButtonLink, Chip, EmptyState, LoadFailed } from "@/components/catalogue/parts";
import { Card, KV, PageHead, Stat, Table, TwoCol, formatDate, Intro } from "@/components/detail";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { humanise } from "@/lib/status";
import { readWhInventory } from "@/lib/untyped";
import type { Database } from "@/lib/database.types";

export const dynamic = "force-dynamic";

type Asn = Pick<
  Database["public"]["Tables"]["wh_asns"]["Row"],
  "id" | "code" | "status" | "expected_date" | "received_at" | "pallets" | "cartons" | "warehouse_code" | "created_at"
>;

export default async function WarehousePage() {
  preloadShell();
  const { supabase, user, orgIds } = await getViewer();
  const head = (
    <>
      <PageHead
        title="Warehouse stock"
        chips={<Chip tone="grey">Foshan</Chip>}
        actions={
          <><ButtonLink href="/warehouse/inbound">Send stock to warehouse</ButtonLink>
          <ButtonLink href="/warehouse/shipment" primary>Request shipment</ButtonLink></>
        }
      />
      <Intro>Send stock to the warehouse, check what’s available and request shipping. You approve the route and charges before dispatch.</Intro>
    </>
  );
  const gate = gateState(user, orgIds, "your stock", "Warehouse accounts");
  if (gate) return <Shell>{head}{gate}</Shell>;

  const { data: orgId, error: orgErr } = await rpc(supabase, "my_org_id");
  if (orgErr) console.error("[warehouse] my_org_id failed:", orgErr.message);

  // wh_portal_inventory returns Json (keys confirmed, BRIEF §3c). ASNs are read from
  // wh_asns, which RLS scopes to the organisation (decision in NIGHT-REPORT).
  const [inv, asns] = await Promise.all([
    orgId ? rpc(supabase, "wh_portal_inventory", { p_org: orgId }) : Promise.resolve({ data: null, error: null }),
    supabase
      .from("wh_asns")
      .select("id, code, status, expected_date, received_at, pallets, cartons, warehouse_code, created_at")
      .order("created_at", { ascending: false })
      .limit(20)
      .returns<Asn[]>(),
  ]);
  if (inv.error) console.error("[warehouse] wh_portal_inventory failed:", inv.error.message);
  if (asns.error) console.error("[warehouse] wh_asns failed:", asns.error.message);

  const stock = readWhInventory(inv.data);
  const units = stock.reduce<number | null>((s, r) => (r.onHand == null ? s : (s ?? 0) + r.onHand), null);
  const incoming = stock.reduce<number | null>((s, r) => (r.incoming == null ? s : (s ?? 0) + r.incoming), null);

  return (
    <Shell>
      {head}
      <TwoCol
        aside={
          <>
            <Card title="Shipments from storage">
              <p className="mb-3 text-sm">Send a request for review, then check the quote and reply in your request. Track dispatched orders separately.</p>
              <div className="flex flex-wrap gap-2">
                <ButtonLink href="/requests?path=shipment">Shipment requests</ButtonLink>
                <ButtonLink href="/shipments">Track shipments</ButtonLink>
              </div>
            </Card>
            <Card title="Your stock stays yours">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Goods you bought are held under your name and never mixed with Octopus-owned stock. You can pull them out,
                sell them through your own channels, or have us dropship them for you.
              </p>
            </Card>
            <Card title="Warehouse">
              <KV rows={[["Location", "Foshan, Guangdong"], ["Carriers", "our partner network"]]} />
            </Card>
            <Card title="Charges">
              <p className="text-[12px] leading-5 text-[#6B7280]">Storage and handling are invoiced monthly and appear under Invoices.</p>
              <div className="mt-2">
                <ButtonLink href="/invoices">See invoices</ButtonLink>
              </div>
            </Card>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <Stat label="Units stored" value={units != null ? units.toLocaleString() : "—"} />
          <Stat label="SKUs" value={stock.length || "—"} />
          <Stat label="Incoming" value={incoming != null ? incoming.toLocaleString() : "—"} sub="Booked, arrived or being checked" />
        </div>

        <section>
          <h2 className="mb-2 text-[14px] font-[650] text-heading">Your stock in Foshan</h2>
          {inv.error || orgErr ? (
            <LoadFailed what="Your stock" />
          ) : stock.length === 0 ? (
            <EmptyState
              title="No stock in storage yet."
              body="Your stock will appear here once the warehouse receives and stores it."
              action={{ label: "Send stock to warehouse", href: "/warehouse/inbound" }}
            />
          ) : (
            <Table
              caption="Stock held on your behalf"
              head={[
                { label: "SKU" },
                { label: "On hand", align: "right" },
                { label: "Reserved", align: "right" },
                { label: "Available", align: "right" },
                { label: "Incoming", align: "right" },
                { label: "Days of cover", align: "right" },
                { label: "Status" },
                { label: "Outbound" },
              ]}
            >
              {stock.map((r, i) => (
                <tr key={r.sku ?? i}>
                  <td>
                    <div className="font-semibold text-heading">{r.name ?? "—"}</div>
                    <div className="font-mono text-[11px] text-[#6B7280]">{r.sku ?? ""}</div>
                  </td>
                  <td className="text-right tabular-nums">{r.onHand?.toLocaleString() ?? "—"}</td>
                  <td className="text-right tabular-nums">{r.reserved?.toLocaleString() ?? "—"}</td>
                  <td className="text-right tabular-nums">{r.available?.toLocaleString() ?? "—"}</td>
                  <td className="text-right tabular-nums">{r.incoming?.toLocaleString() ?? "—"}</td>
                  <td className={`text-right tabular-nums ${r.daysCover != null && r.daysCover < 10 ? "text-[#B91C1C]" : ""}`}>{r.daysCover ?? "—"}</td>
                  <td>{r.status ? <Chip tone={/active|good|ok/i.test(r.status) ? "green" : "amber"}>{humanise(r.status)}</Chip> : "—"}</td>
                  <td>{r.id && r.status==="active" && (r.available??0)>0 ?
                    <ButtonLink href={"/warehouse/shipment?sku="+encodeURIComponent(r.id)}>Request shipment</ButtonLink> : "—"}</td>
                </tr>
              ))}
            </Table>
          )}
        </section>

        <section>
          <h2 className="mb-2 text-[14px] font-[650] text-heading">Incoming deliveries</h2>
          {(asns.data ?? []).length === 0 ? (
            <EmptyState title="No incoming deliveries scheduled." action={{ label: "Send stock to warehouse", href: "/warehouse/inbound" }} />
          ) : (
            <Table caption="Inbound bookings" head={[{ label: "Delivery reference (ASN)" }, { label: "Expected" }, { label: "Pallets", align: "right" }, { label: "Cartons", align: "right" }, { label: "Status" }]}>
              {(asns.data ?? []).map((a) => (
                <tr key={a.id}>
                  <td className="font-mono text-[12px] font-semibold text-heading">{a.code}</td>
                  <td>{formatDate(a.received_at ?? a.expected_date) ?? "—"}</td>
                  <td className="text-right tabular-nums">{a.pallets ?? "—"}</td>
                  <td className="text-right tabular-nums">{a.cartons ?? "—"}</td>
                  <td>
                    <Chip tone={a.received_at ? "green" : /cancel/i.test(a.status) ? "grey" : "blue"}>{humanise(a.status)}</Chip>
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </section>
      </TwoCol>
    </Shell>
  );
}
