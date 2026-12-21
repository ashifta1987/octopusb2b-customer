import {OrderDelivery} from "@/components/Delivery";
import {deliveryBook} from "@/lib/delivery.server";
import { ProductSummary } from "@/components/catalogue/ProductSummary";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip } from "@/components/catalogue/parts";
import { Breadcrumb, Card, KV, Muted, PageHead, Table, TwoCol, formatDate } from "@/components/detail";
import { ActionForm, Field, field } from "@/components/forms";
import { SignInState, NoCompanyState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { money } from "@/lib/status";
import {
  MY_PLEDGE_COLUMNS,
  POOL_COLUMNS,
  type MyPledge,
  type PoolEvent,
  type PoolMember,
  type PoolRow,
  pct,
  poolState,
} from "@/lib/pools";
import { pledgeStatus } from "@/lib/status";
import Link from "next/link";
import { notFound } from "next/navigation";
import { joinPool } from "./actions";

export const dynamic = "force-dynamic";

export default async function PoolPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const poolCode = code;
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "Group buying", href: "/pools" }, { label: poolCode }];

  if (!user) {
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="Group order" />
        <SignInState what="this pool" />
      </Shell>
    );
  }

  const { data: pool, error } = await supabase
    .from("pools")
    .select(POOL_COLUMNS)
    .eq("code", poolCode)
    .maybeSingle()
    .returns<PoolRow | null>();
  if (error) console.error("[pool] pools query failed:", error.message);
  if (!pool) notFound();

  const [product, members, events, mine] = await Promise.all([
    supabase.from("products").select("id, slug, title, image_url, description, moq, unit, incoterm").eq("id", pool.product_id).maybeSingle()
      .returns<{ id: string; slug: string; title: string; image_url: string | null; description: string | null; moq: number; unit: string; incoterm: string | null } | null>(),
    // pool_public_view shows buyers by code and country only — never a name.
    supabase.from("pool_public_view").select("buyer_code, country, is_mine, joined_at, qty, status").eq("pool_id", pool.id)
      .order("joined_at", { ascending: true }).returns<PoolMember[]>(),
    supabase.from("pool_public_events").select("id, created_at, kind, title, body, qty").eq("pool_id", pool.id)
      .order("created_at", { ascending: false }).limit(20).returns<PoolEvent[]>(),
    orgIds.length
      ? supabase.from("pool_pledge_mine_view").select(MY_PLEDGE_COLUMNS).eq("pool_id", pool.id).returns<MyPledge[]>()
      : Promise.resolve({ data: [] as MyPledge[], error: null }),
  ]);
  for (const [n, r] of [["products", product], ["pool_public_view", members], ["pool_public_events", events], ["pool_pledge_mine_view", mine]] as const) {
    if (r.error) console.error(`[pool] ${n} failed:`, r.error.message);
  }

  const org=orgIds.length===1 ? orgIds[0] : (await supabase.rpc("my_org_id")).data;
  const st = poolState(pool);
  const left = Math.max(0, pool.target_qty - pool.filled_qty);
  const unit = product.data?.unit ?? "pcs";
  const myPledge = mine.data?.[0];
  const price = pool.final_price_minor ?? pool.pool_price_minor;

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead
        title="Group order"
        chips={
          <>
            <Chip tone={st.tone}>{st.label}</Chip>
            {pool.status === "open" && <Chip tone="grey">Closes {formatDate(pool.deadline_at)}</Chip>}
          </>
        }
        actions={<ButtonLink href="/pools">Back to pools</ButtonLink>}
      />
      <TwoCol
        aside={
          <>
            <Card title="Pool terms">
              <KV
                rows={[
                  ["Pool price", money(price, pool.currency)],
                  ["Deposit", `${pool.deposit_pct}%`],
                  ["Smallest commitment", `${pool.min_pledge.toLocaleString()} ${unit}`],
                  ["Incoterm", product.data?.incoterm ?? "—"],
                  ["QC before shipment", pool.qc_included ? "Included" : "Not included"],
                  ["Cut-off", formatDate(pool.deadline_at) ?? "—"],
                ]}
              />
            </Card>
            <Card title="If it does not fill">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                The pool expires at the cut-off and the hold is released back to your wallet. Nothing is charged.
              </p>
            </Card>
          </>
        }
      >
        <Card>
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <ProductSummary compact title={product.data?.title ?? "Product"} image={product.data?.image_url}
                description={product.data?.description} href={product.data ? `/sourcing/${encodeURIComponent(product.data.slug || product.data.id)}` : undefined} />
              <div className="text-[12px] text-[#6B7280]">{pool.code}</div>
              <div className="mt-3 h-2 w-full rounded-full bg-[#EEF0F4]">
                <div className="h-2 rounded-full bg-primary" style={{ width: `${pct(pool.filled_qty, pool.target_qty)}%` }} />
              </div>
              <div className="mt-1 text-[12px] text-[#6B7280]">
                {pool.filled_qty.toLocaleString()} of {pool.target_qty.toLocaleString()} {unit} committed by{" "}
                {members.data?.length ?? 0} buyer{members.data?.length === 1 ? "" : "s"} · {left.toLocaleString()} left
              </div>
            </div>
          </div>
        </Card>

        <Card title="Your commitment">
          {orgIds.length === 0 ? (
            <NoCompanyState what="Pool commitments" />
          ) : myPledge ? (
            <KV
              rows={[
                ["Quantity", `${(myPledge.qty ?? 0).toLocaleString()} ${unit}`],
                ["Status", <Chip key="s" tone={pledgeStatus(myPledge.status ?? "").tone}>{pledgeStatus(myPledge.status ?? "").label}</Chip>],
                ["Deposit", money(myPledge.deposit_minor, myPledge.currency)],
                ["Order", myPledge.order_code ?? "—"],
              ]}
            />
          ) : pool.status !== "open" ? (
            <Muted>This pool is no longer taking commitments.</Muted>
          ) : (
            <>
              <p className="mb-3 text-[12px] text-[#6B7280]">
                Wallet credit covering the deposit is held, not charged. It is charged only when the pool fills and the
                price locks.
              </p>
              {org && orgIds.includes(org) ? <ActionForm requireDelivery key={pool.id} action={joinPool} submit="Join the pool">
                <input type="hidden" name="org" value={org}/>
                <p className="mb-2 text-sm">The deposit covers your group commitment. Freight is confirmed separately.</p>
                <OrderDelivery key={pool.id} book={await deliveryBook(org)}>
                <input type="hidden" name="pool_id" value={pool.id} />
                <input type="hidden" name="code" value={pool.code} />
                <input type="hidden" name="min" value={pool.min_pledge} />
                <div className="grid max-w-[480px] grid-cols-2 gap-3">
                  <Field label={`Quantity (${unit})`} help={`${left.toLocaleString()} left before the cut-off`}>
                    <input name="qty" inputMode="numeric" defaultValue={pool.min_pledge} className={field} />
                  </Field>
                </div>
                <label className="mt-3 flex items-center gap-2 text-[12px] text-[#374151]">
                  <input type="checkbox" name="agree" value="yes" /> Hold the deposit on my wallet until the pool fills or expires.
                </label>
                </OrderDelivery>
              </ActionForm> : <Muted>Select a company to join.</Muted>}
            </>
          )}
        </Card>

        <Card title="Who is in">
          {members.data && members.data.length > 0 ? (
            <Table caption="Buyers committed to this pool" head={[{ label: "Buyer" }, { label: "Joined" }, { label: "Qty", align: "right" }, { label: "Status" }]}>
              {members.data.map((m, i) => (
                <tr key={i}>
                  <td>{m.is_mine ? "You" : `Buyer in ${m.country ?? "—"}`}</td>
                  <td>{formatDate(m.joined_at) ?? "—"}</td>
                  <td className="text-right tabular-nums">{(m.qty ?? 0).toLocaleString()}</td>
                  <td>
                    <Chip tone={pledgeStatus(m.status ?? "").tone}>{pledgeStatus(m.status ?? "").label}</Chip>
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Muted>No one has committed yet.</Muted>
          )}
        </Card>

        {events.data && events.data.length > 0 && (
          <Card title="Activity">
            <ul className="space-y-1.5 text-[13px]">
              {events.data.map((e) => (
                <li key={e.id ?? e.created_at} className="flex gap-3">
                  <span className="w-24 shrink-0 text-[12px] text-[#6B7280]">{formatDate(e.created_at)}</span>
                  <span className="text-heading">{e.title ?? e.kind}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </TwoCol>
    </Shell>
  );
}
