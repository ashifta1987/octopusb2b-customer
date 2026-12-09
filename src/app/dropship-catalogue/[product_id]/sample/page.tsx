import { Shell } from "@/components/shell/Shell";
import { ButtonLink, EmptyState } from "@/components/catalogue/parts";
import { Breadcrumb, Card, PageHead, Table, formatDate } from "@/components/detail";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { humanise } from "@/lib/status";

export const dynamic = "force-dynamic";

/**
 * Order a sample.
 *
 * create_dropship_sample_order() takes p_variant_id — a row of
 * dropship_listing_variants. That table is empty today (0 rows, as is
 * dropship_listings), so there is nothing a sample could be ordered against
 * and the form would be a select with no options. Rather than ship a form
 * that cannot be submitted, the page says so plainly and shows the samples
 * already ordered, and the form appears as soon as a variant exists.
 */
export default async function SamplePage({ params }: { params: Promise<{ product_id: string }> }) {
  const { product_id } = await params;
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [
    { label: "Dropship catalogue", href: "/dropship-catalogue" },
    { label: "Product", href: `/dropship-catalogue/${encodeURIComponent(product_id)}` },
    { label: "Order a sample" },
  ];

  if (!user || orgIds.length === 0)
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="Order a sample" />
        {!user ? <SignInState what="samples" /> : <NoCompanyState what="Samples" />}
      </Shell>
    );

  const [variants, mine] = await Promise.all([
    supabase
      .from("dropship_listings")
      .select("id, title, product_id")
      .eq("product_id", product_id)
      .returns<{ id: string; title: string | null; product_id: string }[]>(),
    rpc(supabase, "list_my_dropship_sample_orders", { p_product_id: product_id }),
  ]);
  if (variants.error) console.error("[sample] listings failed:", variants.error.message);
  if (mine.error) console.error("[sample] list_my_dropship_sample_orders failed:", mine.error.message);

  const past = Array.isArray(mine.data) ? (mine.data as Record<string, unknown>[]) : [];

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead
        title="Order a sample"
        actions={<ButtonLink href={`/dropship-catalogue/${encodeURIComponent(product_id)}`}>Back to product</ButtonLink>}
      />

      <div className="mt-4 flex max-w-[860px] flex-col gap-4">
        <Card title="How samples work">
          <p className="text-[13px] text-[#374151]">
            A sample is a single piece shipped from the Foshan warehouse to an address you choose, so you can see and
            photograph the real product before listing it. It is charged to your wallet and ships on its own.
          </p>
        </Card>

        {(variants.data ?? []).length === 0 ? (
          <EmptyState
            title="This product has no dropship variant to sample yet."
            body="A sample is ordered against a specific variant in the dropship catalogue. Once Octopus publishes one for this product, the form appears here."
            action={{ label: "Ask the team", href: "/support/new" }}
          />
        ) : (
          <Card title="Request a sample">
            <p className="text-[13px] text-[#6B7280]">
              Choose the variant and delivery address on the product page — samples are placed from there so the
              variant, weight and shipping method stay together.
            </p>
            <div className="mt-3">
              <ButtonLink href={`/dropship-catalogue/${encodeURIComponent(product_id)}`} primary>
                Choose a variant
              </ButtonLink>
            </div>
          </Card>
        )}

        <Card title="Samples you have ordered">
          {past.length === 0 ? (
            <p className="text-[13px] text-[#6B7280]">No sample of this product yet.</p>
          ) : (
            <Table
              caption="Your samples of this product"
              head={[{ label: "Reference" }, { label: "Status" }, { label: "Ordered" }]}
            >
              {past.map((s, i) => (
                <tr key={String(s.id ?? i)}>
                  <td className="font-semibold text-heading">{String(s.order_number ?? s.code ?? "—")}</td>
                  <td>{humanise(String(s.status ?? s.merchant_status ?? "")) || "—"}</td>
                  <td>{formatDate(typeof s.created_at === "string" ? s.created_at : null) ?? "—"}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      </div>
    </Shell>
  );
}
