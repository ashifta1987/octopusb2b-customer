import { Markets } from "@/components/country";
import { ProductSummary } from "@/components/catalogue/ProductSummary";
import { randomUUID } from "node:crypto";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb, Card, KV, PageHead, TwoCol } from "@/components/detail";
import { ActionForm, Field, area, field } from "@/components/forms";
import { DropshipNoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import Link from "next/link";
import { requestDropship } from "./actions";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function DropshipNewPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const productId = firstParam(sp.product) ?? "";
  const isPrivate = firstParam(sp.private) === "1";
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "My dropship store", href: "/dropship" }, { label: "Request dropshipping" }];

  if (!user || orgIds.length === 0) {
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="Request dropshipping" />
        {!user ? <SignInState what="the dropship request form" /> : <DropshipNoCompanyState />}
      </Shell>
    );
  }

  let product: { title: string; image_url: string | null; description: string | null } | null = null;
  if (UUID.test(productId)) {
    const { data } = await supabase.from("products").select("title, image_url, description").eq("id", productId).eq("status","live").is("archived_at",null).maybeSingle().returns<{ title: string; image_url: string | null; description: string | null } | null>();
    product = data;
  }

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead title="Request dropshipping" actions={<ButtonLink href="/dropship">My stores</ButtonLink>} />
      <TwoCol
        aside={
          <>
            <Card title="What it costs">
              <KV
                rows={[
                  ["Goods", "ex-warehouse price"],
                  ["Shipping", "per order, by route"],
                  ["Storage (own stock)", "billed monthly"],
                ]}
              />
              <p className="mt-2 text-[12px] text-[#6B7280]">We reply with the landed price per market before anything is charged.</p>
            </Card>
            <Card title="Already selling?">
              <p className="text-[12px] text-[#6B7280]">Connect Shopify to manage your products and orders.</p>
              <div className="mt-2">
                <Link href="/integrations" className="text-[12px] font-semibold text-primary">
                  Shopify setup
                </Link>
              </div>
            </Card>
          </>
        }
      >
        <Card>
          <ActionForm requireVerification action={requestDropship} submit="Send request">
            <input type="hidden" name="idem" value={randomUUID()} />
            {product && <input type="hidden" name="source_id" value={productId} />}
            <fieldset>
              <legend className="mb-2 text-[14px] font-[650] text-heading">Which kind</legend>
              <p className="mb-2 text-[12px] text-[#6B7280]">
                Both have a minimum order of 1 pc and ship white-label from Foshan. The difference is who owns the stock.
              </p>
              <div className="grid grid-cols-2 gap-2 text-[13px]">
                <label className="flex items-start gap-2 rounded-control border border-line p-3">
                  <input type="radio" name="kind" value="octopus" defaultChecked={!isPrivate} className="mt-1" />
                  <span>
                    <span className="font-semibold text-heading">Octopus stock</span>
                    <span className="block text-[12px] text-[#6B7280]">Ask Octopus to buy and receive stock. You can select it in My Products after a new dropshipping listing is approved.</span>
                  </span>
                </label>
                <label className="flex items-start gap-2 rounded-control border border-line p-3">
                  <input type="radio" name="kind" value="own" defaultChecked={isPrivate} className="mt-1" />
                  <span>
                    <span className="font-semibold text-heading">Your own stock</span>
                    <span className="block text-[12px] text-[#6B7280]">You buy a run, we store and ship it. Storage billed monthly.</span>
                  </span>
                </label>
              </div>
            </fieldset>

            <h2 className="mb-2 mt-5 text-[14px] font-[650] text-heading">Product</h2>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                {product && <div className="mb-2"><ProductSummary title={product.title} image={product.image_url} description={product.description} /></div>}
                <Field label="Which product">
                  <input name="title" required defaultValue={product?.title ?? ""} placeholder="Product name or SKU" className={field} />
                </Field>
              </div>
              <Field label="Link (optional)" help="A product page or a listing you like">
                <input name="link" type="url" className={field} />
              </Field>
              <Field label="Expected monthly volume" help="Helps us hold enough stock">
                <select name="band" defaultValue="" className={field}>
                  <option value="">Not sure yet</option>
                  <option value="1-50">1 to 50 orders</option>
                  <option value="50-150">50 to 150 orders</option>
                  <option value="150-300">150 to 300 orders</option>
                  <option value="300+">More than 300 orders</option>
                </select>
              </Field>
              <Markets label="Markets you ship to" name="countries" limit={30} />
              <Field label="Target landed price (US$, optional)" help="Per piece, at your buyer's door">
                <input name="target" inputMode="decimal" className={field} />
              </Field>
            </div>

            <h2 className="mb-2 mt-5 text-[14px] font-[650] text-heading">Your store</h2>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Platform">
                <select name="platform" className={field}>
                  <option>Shopify</option>
                  <option>WooCommerce</option>
                  <option>Amazon FBM</option>
                  <option>Your own site via API</option>
                  <option>Not selling online yet</option>
                </select>
              </Field>
              <Field label="Store address">
                <input name="store" placeholder="your-store.myshopify.com" className={field} />
              </Field>
              <div className="col-span-2">
                <Field label="Packing and branding" help="What the buyer should see in the box">
                  <textarea name="packing" rows={3} className={area} />
                </Field>
              </div>
            </div>
            <label className="mt-3 flex items-center gap-2 text-[13px] text-[#374151]">
              <input type="checkbox" name="brand" value="yes" /> Add my own branding
            </label>
          </ActionForm>
        </Card>
      </TwoCol>
    </Shell>
  );
}
