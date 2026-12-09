import { Shell } from "@/components/shell/Shell";
import { ButtonLink } from "@/components/catalogue/parts";
import { Breadcrumb, Card, KV, Muted, PageHead, TwoCol } from "@/components/detail";
import { ActionForm, Field, area, field } from "@/components/forms";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { readWhInventory } from "@/lib/untyped";
import { GUESSED_PAYLOAD_WRITES } from "@/lib/guarded";
import Link from "next/link";
import { bookInbound } from "./actions";

export const dynamic = "force-dynamic";

export default async function InboundPage() {
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "My stock (3PL)", href: "/warehouse" }, { label: "Book an inbound" }];
  const gate = gateState(user, orgIds, "the inbound form", "Warehouse accounts");
  if (gate)
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="Book an inbound" />
        {gate}
      </Shell>
    );

  const { data: org } = await rpc(supabase, "my_org_id");
  const inv = org ? await rpc(supabase, "wh_portal_inventory", { p_org: org }) : { data: null, error: null };
  if (inv.error) console.error("[inbound] wh_portal_inventory failed:", inv.error.message);
  const items = readWhInventory(inv.data).filter((r) => r.itemId);
  const live = GUESSED_PAYLOAD_WRITES.wh_create_asn;

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead title="Book an inbound" actions={<ButtonLink href="/warehouse">Back</ButtonLink>} />
      <TwoCol
        aside={
          <>
            <Card title="Before you send">
              <ul className="list-disc space-y-1 pl-4 text-[12px] text-[#374151]">
                <li>Every carton marked with the SKU and quantity</li>
                <li>The ASN number on the paperwork</li>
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
          {!live && (
            <p className="mb-3 rounded-control bg-[#FEF9C3] px-3 py-2 text-[12px] text-[#854D0E]">
              Online inbound booking is not switched on yet. You can fill this in, but nothing will be sent. Contact Support
              to book.
            </p>
          )}
          {items.length === 0 ? (
            <Muted>
              Inbounds are booked against products already set up in your warehouse account. None were found — ask Support
              to set up a new SKU first.
            </Muted>
          ) : (
            <ActionForm action={bookInbound} submit="Book the inbound">
              <h2 className="mb-2 text-[14px] font-[650] text-heading">What is arriving</h2>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <Field label="Product">
                    <select name="item_id" className={field}>
                      {items.map((i) => (
                        <option key={i.itemId!} value={i.itemId!}>
                          {i.name ?? i.sku}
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
                  <select name="source" className={field}>
                    <option value="factory">Factory</option>
                    <option value="warehouse">Another warehouse</option>
                    <option value="courier">Your own courier</option>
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
