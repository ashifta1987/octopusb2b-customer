import { Shell } from "@/components/shell/Shell";
import { ButtonLink, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, Card, PageHead, TwoCol } from "@/components/detail";
import { ActionForm, Field, area, field } from "@/components/forms";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { GUESSED_PAYLOAD_WRITES } from "@/lib/guarded";
import { startBrandJob } from "./actions";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PLACES = [
  ["Product housing", "Pad print or laser, 1 to 2 colours"],
  ["Inner colour box", "4C offset, matt or gloss lamination"],
  ["User manual", "Languages you sell in"],
  ["EAN or UPC barcode", "Yours, or allocated by us"],
  ["Master carton marks", "Shipping marks, 1 to 2 colours"],
];

export default async function BrandNewPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const productParam = firstParam(sp.product) ?? "";
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "Make My Brand", href: "/brand" }, { label: "Start a brand job" }];
  const gate = gateState(user, orgIds, "the brand job form", "Brand jobs");
  if (gate)
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="Start a Make My Brand job" />
        {gate}
      </Shell>
    );

  let product: { id: string; title: string; moq: number } | null = null;
  if (UUID.test(productParam)) {
    const { data } = await supabase.from("products").select("id, title, moq").eq("id", productParam).maybeSingle()
      .returns<{ id: string; title: string; moq: number } | null>();
    product = data ?? null;
  }
  const live = GUESSED_PAYLOAD_WRITES.create_brand_project;

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead title="Start a Make My Brand job" actions={<ButtonLink href="/brand">Back</ButtonLink>} />
      <TwoCol
        aside={
          <>
            <Card title="What branding costs">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Quoted with the run, not charged now. A brand quote appears under Quotes alongside the product quote. The
                print plate is yours to reuse on a repeat run.
              </p>
            </Card>
            <Card title="No artwork yet?">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Send what you have, even a photo of a label. Our studio redraws it as vector and sends it back with the
                proof.
              </p>
            </Card>
          </>
        }
      >
        <Card>
          {!live && (
            <p className="mb-3 rounded-control bg-[#FEF9C3] px-3 py-2 text-[12px] text-[#854D0E]">
              Starting a brand job online is not switched on yet. You can fill this in, but nothing will be sent.
            </p>
          )}
          <ActionForm action={startBrandJob} submit="Send to the factory">
            <h2 className="mb-2 text-[14px] font-[650] text-heading">What we are branding</h2>
            <div className="grid grid-cols-2 gap-3">
              {product ? (
                <div className="col-span-2 rounded-control border border-line bg-[#FAFBFC] px-3 py-2 text-[13px] text-heading">
                  <input type="hidden" name="product_id" value={product.id} />
                  {product.title}
                </div>
              ) : (
                <div className="col-span-2">
                  <Field label="Product link" help="A catalogue product page, or describe the product">
                    <input name="product_link" className={field} />
                  </Field>
                </div>
              )}
              <Field label="Run quantity" help="Branding is produced with the run">
                <input name="quantity" inputMode="numeric" defaultValue={product?.moq ?? ""} className={field} />
              </Field>
              <Field label="Brand name">
                <input name="brand_name" className={field} />
              </Field>
            </div>

            <h2 className="mb-1 mt-5 text-[14px] font-[650] text-heading">Where your brand goes</h2>
            <p className="mb-2 text-[12px] text-[#6B7280]">Each one needs artwork before the proof.</p>
            <div className="space-y-1.5">
              {PLACES.map(([name, sub]) => (
                <label key={name} className="flex items-start gap-2 text-[13px]">
                  <input type="checkbox" name="places" value={name} className="mt-1" />
                  <span>
                    <span className="font-semibold text-heading">{name}</span>
                    <span className="block text-[12px] text-[#6B7280]">{sub}</span>
                  </span>
                </label>
              ))}
            </div>

            <h2 className="mb-2 mt-5 text-[14px] font-[650] text-heading">Artwork</h2>
            <p className="mb-2 text-[12px] text-[#6B7280]">
              File upload is not available here yet; send artwork through Support after you submit.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Brand colours" help="Pantone or hex">
                <input name="colours" className={field} />
              </Field>
              <Field label="Manual languages" help="Separated by commas">
                <input name="languages" className={field} />
              </Field>
              <div className="col-span-2">
                <Field label="Notes for the factory">
                  <textarea name="note" rows={3} className={area} />
                </Field>
              </div>
            </div>
          </ActionForm>
        </Card>
      </TwoCol>
    </Shell>
  );
}
