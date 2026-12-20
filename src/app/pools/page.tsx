import { ProductSummary } from "@/components/catalogue/ProductSummary";
import { Shell, preloadShell } from "@/components/shell/Shell";
import { ButtonLink, Chip, EmptyState, FilterTabs, LoadFailed, firstParam, withParams } from "@/components/catalogue/parts";
import { Card, Intro, KV, PageHead, TwoCol, formatDate } from "@/components/detail";
import { SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { money } from "@/lib/status";
import { MY_PLEDGE_COLUMNS, POOL_COLUMNS, POOL_GROUPS, type MyPledge, type PoolRow, pct, poolState } from "@/lib/pools";
import Link from "next/link";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };

export default async function PoolsPage({ searchParams }: { searchParams: Promise<Search> }) {
  preloadShell();
  const sp = await searchParams;
  const tab = firstParam(sp.tab) ?? "open";
  const { supabase, user, orgIds } = await getViewer();

  const ref = firstParam(sp.product) ?? "";
  const product = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(ref) ? ref : "";
  const head = (
    <>
      <PageHead title="MOQ pools" actions={<ButtonLink href="/products">Open a pool from a product</ButtonLink>} />
      <Intro>
        Buy under a factory minimum by sharing one production run with other buyers, at the pool price. If you need
        only a handful, the dropship catalogue starts at 1 pc.
      </Intro>
    </>
  );

  // pools is publicly readable by RLS, but no rows are visible signed out today (BRIEF §3A).
  if (!user) {
    return (
      <Shell>
        {head}
        <SignInState what="open MOQ pools" />
      </Shell>
    );
  }

  const [pools, mine] = await Promise.all([
    supabase.from("pools").select(POOL_COLUMNS).order("deadline_at", { ascending: true }).limit(200).returns<PoolRow[]>(),
    orgIds.length
      ? supabase.from("pool_pledge_mine_view").select(MY_PLEDGE_COLUMNS).order("joined_at", { ascending: false }).returns<MyPledge[]>()
      : Promise.resolve({ data: [] as MyPledge[], error: null }),
  ]);
  if (pools.error) console.error("[pools] pools query failed:", pools.error.message);
  if (mine.error) console.error("[pools] pool_pledge_mine_view failed:", mine.error.message);

  const all = pools.data ?? [];
  const pledges = mine.data ?? [];
  const joinedIds = new Set(pledges.map((p) => p.pool_id));
  const titles = new Map<string, {title: string; image_url: string | null}>();
  const ids = [...new Set([...all.map((p) => p.product_id), ...(product ? [product] : [])])];
  if (ids.length) {
    const t = await supabase.from("products").select("id, title, image_url, moq, unit").in("id", ids).returns<{ id: string; title: string; image_url: string | null; moq: number; unit: string }[]>();
    for (const p of t.data ?? []) titles.set(p.id, p);
  }

  const inGroup = (p: PoolRow, g: string) =>
    g === "joined" ? joinedIds.has(p.id) : (POOL_GROUPS[g as keyof typeof POOL_GROUPS] as readonly string[] | undefined)?.includes(p.status);
  const rows = all.filter((p) => inGroup(p, tab));
  const count = (g: string) => all.filter((p) => inGroup(p, g)).length;

  const held = pledges.filter((p) => p.status === "pending" || p.status === "paid");
  const earliest = held.map((p) => p.deadline_at).filter((d): d is string => Boolean(d)).sort()[0];

  return (
    <Shell>
      {head}
      {product && (
        <div className="my-4 rounded-card border border-line bg-white p-4">
          {titles.has(product) && <div className="mb-3"><ProductSummary compact title={titles.get(product)!.title} image={titles.get(product)?.image_url} /></div>}
          <p className="mb-3 text-sm">Looking for a smaller production run? Ask the sourcing team to review this product for an MOQ pool. No funds are reserved.</p>
          <ButtonLink href={"/support/new?topic=pool&product="+product} primary>Request a pool for this product</ButtonLink>
        </div>
      )}
      <TwoCol
        aside={
          <>
            <Card title="Your commitments">
              <KV
                rows={[
                  ["Pools joined", String(pledges.length)],
                  ["Earliest cut-off", formatDate(earliest) ?? "—"],
                ]}
              />
              <div className="mt-3">
                <Link href="/wallet" className="text-[12px] font-semibold text-primary">
                  See holds in your wallet
                </Link>
              </div>
            </Card>
            <Card title="Can’t find a pool?">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Open one from any product in the sourcing catalogue. We publish it to other buyers and chase the fill.
              </p>
              <div className="mt-2">
                <ButtonLink href="/products">Browse products</ButtonLink>
              </div>
            </Card>
          </>
        }
      >
        <section>
          <FilterTabs
            tabs={[
              { key: "open", label: "Open" },
              { key: "joined", label: "You joined" },
              { key: "filled", label: "Filled" },
              { key: "expired", label: "Expired" },
            ].map((t) => ({ label: t.label, href: withParams("/pools", { tab: t.key }), count: count(t.key), on: tab === t.key }))}
          />
          <div className="mt-3">
            {pools.error ? (
              <LoadFailed what="MOQ pools" />
            ) : rows.length === 0 ? (
              <EmptyState
                title={tab === "joined" ? "You have not joined a pool yet." : "No pools in this list right now."}
                body="Open a pool from any product to share a run with other buyers."
                action={{ label: "Browse products", href: "/products" }}
              />
            ) : (
              <div className="rounded-card border border-line bg-white">
                {rows.map((p) => {
                  const st = poolState(p);
                  const fill = pct(p.filled_qty, p.target_qty);
                  return (
                    <div key={p.id} className="flex items-center gap-4 border-b border-[#EEF0F4] p-4 last:border-0">
                      <div className="min-w-0 flex-1">
                        <ProductSummary compact title={titles.get(p.product_id)?.title ?? "Pool"} image={titles.get(p.product_id)?.image_url} href={`/pools/${encodeURIComponent(p.code)}`} />
                        <div className="text-[12px] text-[#6B7280]">
                          {p.code} · target {p.target_qty.toLocaleString()}
                        </div>
                        <div className="mt-2 h-1.5 w-full max-w-[360px] rounded-full bg-[#EEF0F4]">
                          <div className="h-1.5 rounded-full bg-primary" style={{ width: `${fill}%` }} />
                        </div>
                        <div className="mt-1 text-[11px] text-[#6B7280]">
                          {p.filled_qty.toLocaleString()} of {p.target_qty.toLocaleString()} committed
                          {joinedIds.has(p.id) && " · you are in"}
                        </div>
                      </div>
                      <div className="w-28 text-right">
                        <div className="text-[11px] text-[#6B7280]">Pool price</div>
                        <div className="text-[13px] font-semibold text-heading tabular-nums">
                          {money(p.final_price_minor ?? p.pool_price_minor, p.currency)}
                        </div>
                      </div>
                      <div className="w-24 text-right">
                        <div className="text-[11px] text-[#6B7280]">Cut-off</div>
                        <div className="text-[13px] text-heading">{p.status === "open" ? formatDate(p.deadline_at) : "closed"}</div>
                      </div>
                      <Chip tone={st.tone}>{st.label}</Chip>
                      <Link href={`/pools/${encodeURIComponent(p.code)}`} className="w-16 text-right text-[12px] font-semibold text-primary">
                        {p.status === "open" && !joinedIds.has(p.id) ? "Join" : "View"}
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <Card title="How a pool works">
          <ol className="grid grid-cols-4 gap-3 text-[12px]">
            {[
              ["Commit your quantity", "Wallet credit covering the deposit is held, not charged."],
              ["The pool fills", "Other buyers add their quantities toward the target."],
              ["Price locks, deposit charged", "Only once total pledges reach the target."],
              ["Or it expires", "The hold is released back to your wallet."],
            ].map(([t, b], i) => (
              <li key={t}>
                <div className="text-[11px] font-semibold text-primary">0{i + 1}</div>
                <div className="font-semibold text-heading">{t}</div>
                <div className="text-[#6B7280]">{b}</div>
              </li>
            ))}
          </ol>
        </Card>
      </TwoCol>
    </Shell>
  );
}
