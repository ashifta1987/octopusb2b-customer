import { Shell } from "@/components/shell/Shell";
import { ButtonLink } from "@/components/catalogue/parts";
import { Breadcrumb, Card, KV, Muted, PageHead, TwoCol } from "@/components/detail";
import { ActionForm, Field, area, field } from "@/components/forms";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import Link from "next/link";
import { bookInbound } from "./actions";

export const dynamic = "force-dynamic";

export default async function InboundPage() {
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "Warehouse stock", href: "/warehouse" }, { label: "Send stock to warehouse" }];
  const gate = gateState(user, orgIds, "the stock delivery form", "Warehouse accounts");
  if (gate)
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="Send stock to warehouse" />
        {gate}
      </Shell>
    );

  // wh_client_skus: the organisation's own warehouse SKUs (direct read,
  // RLS-scoped). Only active SKUs can be booked (BRIEF §3b).
  const { data: skus, error } = await supabase
    .from("wh_client_skus")
    .select("id, sku, name, status")
    .eq("status", "active")
    .order("name", { ascending: true })
    .returns<{ id: string; sku: string; name: string; status: string }[]>();
  if (error) console.error("[inbound] wh_client_skus failed:", error.message);
  const items = skus ?? [];

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead title="Send stock to warehouse" actions={<ButtonLink href="/warehouse">Back</ButtonLink>} />
      <TwoCol
        aside={
          <>
            <Card title="Before you send">
              <ul className="list-disc space-y-1 pl-4 text-[12px] text-[#374151]">
                <li>Every carton marked with the SKU and quantity</li>
                <li>The delivery reference (ASN) on the paperwork</li>
                <li>Pallets shrink-wrapped</li>
                <li>Battery, liquid, magnet or powder declared</li>
              </ul>
            </Card>
            <Card title="Charges">
              <p className="text-[12px] text-[#6B7280]">
                Receiving and putaway are billed to your wallet at month end with the rest of your warehouse charges, at
                the rate card in force.
              </p>
            </Card>
            <Card title="Your stock stays yours">
              <p className="text-[12px] text-[#6B7280]">Goods you send are held under your name and never mixed with Octopus stock.</p>
              <div className="mt-2">
                <Link href="/warehouse" className="text-[12px] font-semibold text-primary">
                  See your stock
                </Link>
              </div>
            </Card>
          </>
        }
      >
        <Card>
          {items.length === 0 ? (
            <Muted>
              Choose an active product in your warehouse account. None were found — ask Support to set
              up a SKU first.
            </Muted>
          ) : (
            <ActionForm requireVerification action={bookInbound} submit="Schedule delivery">
              <h2 className="mb-2 text-[14px] font-[650] text-heading">What is arriving</h2>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <Field label="Product">
                    <select name="sku_id" className={field}>
                      {items.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} — {i.sku}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Field label="Quantity">
                  <input name="qty" inputMode="numeric" required className={field} />
                </Field>
                <Field label="Cartons">
                  <input name="cartons" inputMode="numeric" className={field} />
                </Field>
                <Field label="Pallets">
                  <input name="pallets" inputMode="numeric" className={field} />
                </Field>
                <Field label="Coming from">
                  <select name="source_label" className={field}>
                    <option value="Coming from: factory">Factory</option>
                    <option value="Coming from: another warehouse">Another warehouse</option>
                    <option value="Coming from: own courier">Your own courier</option>
                  </select>
                </Field>
              </div>
              <h2 className="mb-2 mt-5 text-[14px] font-[650] text-heading">When and how</h2>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Expected date">
                  <input name="expected" type="date" required className={field} />
                </Field>
                <Field label="Transport">
                  <select name="transport" className={field}>
                    <option>Factory delivers</option>
                    <option>Our truck collects</option>
                    <option>Your courier delivers</option>
                  </select>
                </Field>
                <div className="col-span-2">
                  <Field label="Handling on arrival" help="Anything we should do as it lands">
                    <textarea name="handling" rows={3} className={area} />
                  </Field>
                </div>
              </div>
            </ActionForm>
          )}
        </Card>
      </TwoCol>
    </Shell>
  );
}
