import { ProductSummary } from "@/components/catalogue/ProductSummary";
import { historyPhotos } from "@/lib/product-previews";
import { Shell } from "@/components/shell/Shell";
import { Breadcrumb, Card, PageHead, formatDate } from "@/components/detail";
import { ActionForm, Field, area } from "@/components/forms";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { STORE_ORDER_COLUMNS, type StoreOrder } from "@/lib/storeorders";
import { openClaim } from "./actions";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ClaimPage({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const orderNumber = decodeURIComponent(number);
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [
    { label: "My dropship store", href: "/dropship" },
    { label: orderNumber, href: `/dropship/orders/${encodeURIComponent(orderNumber)}` },
    { label: "Raise a claim" },
  ];

  if (!user || orgIds.length === 0)
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="Raise a claim" />
        {!user ? <SignInState what="this order" /> : <NoCompanyState what="Dropship orders" />}
      </Shell>
    );

  const { data } = await supabase
    .from("store_orders")
    .select(STORE_ORDER_COLUMNS)
    .eq("order_number", orderNumber)
    .limit(1)
    .returns<StoreOrder[]>();
  const o = data?.[0];
  if (!o) notFound();
  const { data: lines } = await supabase.from("store_order_items").select("id,product_id,title_snapshot,variant_label,qty")
    .eq("store_order_id", o.id).returns<{id: string; product_id: string; title_snapshot: string; variant_label: string | null; qty: number}[]>();
  const photos = await historyPhotos(supabase, (lines ?? []).map(l => l.product_id), true);

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead title={`Claim on ${o.external_order_name ?? o.order_number}`} />
      <div className="mt-4 max-w-[760px] flex flex-col gap-4">
        {lines?.map(line => <ProductSummary key={line.id} title={line.title_snapshot} image={photos.get(line.product_id)}>
          <span>Qty {line.qty}</span><span>{line.variant_label}</span>
        </ProductSummary>)}
        <Card title="Before you start">
          <p className="text-[13px] text-[#374151]">
            A claim is for a parcel that is lost or arrived damaged. It opens a case and a support ticket, and the
            money for the order stays with Octopus until the case is decided.
          </p>
          <p className="mt-2 text-[13px] text-[#6B7280]">
            A parcel counts as lost only after a set number of days with no tracking movement, and damaged items are
            reported within the claim window after delivery. If it is too early or too late, you will be told exactly
            when the window opens or closed.
          </p>
          <p className="mt-2 text-[12px] text-[#6B7280]">
            Order placed {formatDate(o.created_at) ?? "—"}
            {o.delivered_at ? ` · delivered ${formatDate(o.delivered_at)}` : ""}
          </p>
        </Card>

        <Card title="What happened">
          <ActionForm
            action={openClaim.bind(null, o.id, o.order_number)}
            submit="Send claim"
            done={<p className="text-[13px] text-heading">Your claim is open. Support will reply in your tickets.</p>}
          >
            <fieldset>
              <legend className="block text-[12px] font-semibold text-heading">The parcel is</legend>
              <div className="mt-1.5 flex flex-col gap-1.5 text-[13px] text-[#374151]">
                <label className="flex items-center gap-2">
                  <input type="radio" name="kind" value="lost" defaultChecked /> Lost — tracking has stopped moving
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="kind" value="damaged" /> Damaged, or the wrong item arrived
                </label>
              </div>
            </fieldset>

            <fieldset className="mt-3">
              <legend className="block text-[12px] font-semibold text-heading">You would like</legend>
              <div className="mt-1.5 flex flex-col gap-1.5 text-[13px] text-[#374151]">
                <label className="flex items-center gap-2">
                  <input type="radio" name="choice" value="reship" defaultChecked /> A reship to the same address
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="choice" value="refund" /> A refund to your wallet
                </label>
              </div>
            </fieldset>

            <div className="mt-3">
              <Field
                label="Describe it"
                help="For a damaged parcel, support will ask for photos in the ticket — you cannot attach them here yet."
              >
                <textarea name="message" rows={5} className={area} required minLength={10} maxLength={2000} />
              </Field>
            </div>
          </ActionForm>
        </Card>
      </div>
    </Shell>
  );
}
