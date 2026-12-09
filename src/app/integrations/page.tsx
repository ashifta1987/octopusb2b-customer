import { Shell } from "@/components/shell/Shell";
import { Chip, EmptyState, LoadFailed } from "@/components/catalogue/parts";
import { Card, Intro, PageHead, Table, TwoCol } from "@/components/detail";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { humanise } from "@/lib/status";
import { readDsChannels } from "@/lib/untyped";

export const dynamic = "force-dynamic";

function when(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export default async function IntegrationsPage() {
  const { supabase, user, orgIds } = await getViewer();
  const head = (
    <>
      <PageHead title="My sales channels" />
      <Intro>
        Connect the places you sell. Stock, prices and tracking flow between Octopus and each channel, so you keep one
        source of truth in Foshan.
      </Intro>
    </>
  );
  const gate = gateState(user, orgIds, "your sales channels", "Sales channels");
  if (gate) return <Shell>{head}{gate}</Shell>;

  // ds_channels_page returns Json (keys confirmed, BRIEF §3c).
  const { data, error } = await rpc(supabase, "ds_channels_page");
  if (error) console.error("[integrations] ds_channels_page failed:", error.message);
  const { connections, storesUsed, storesLimit, planName } = readDsChannels(data);

  return (
    <Shell>
      {head}
      <TwoCol
        aside={
          <>
            <Card title="Who can change this">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Only an owner can connect or disconnect a channel. Buyers and finance can see this page but not change it.
              </p>
            </Card>
            <Card title="Connecting a channel">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Connecting a new store is done with your account manager for now. Ask through Support and include your
                store address.
              </p>
            </Card>
          </>
        }
      >
        {error ? (
          <LoadFailed what="Your sales channels" />
        ) : (
          <>
            <section>
              <div className="mb-2 flex items-baseline justify-between">
                <h2 className="text-[14px] font-[650] text-heading">Sales channels</h2>
                {storesUsed != null && storesLimit != null && (
                  <span className="text-[12px] text-[#6B7280]">
                    {storesUsed} of {storesLimit} stores{planName ? ` on ${planName}` : ""}
                  </span>
                )}
              </div>
              {connections.length === 0 ? (
                <EmptyState
                  title="No channels connected yet."
                  body="Connect your store and products, orders and tracking sync both ways."
                  action={{ label: "Ask Support to connect", href: "/support/new?topic=channel" }}
                />
              ) : (
                <Table
                  caption="Connected sales channels"
                  head={[{ label: "Channel" }, { label: "Store" }, { label: "Status" }, { label: "Syncs" }, { label: "Last sync" }]}
                >
                  {connections.map((c, i) => (
                    <tr key={i}>
                      <td className="font-semibold text-heading">{c.platform ? humanise(c.platform) : "—"}</td>
                      <td>
                        {c.storeUrl ?? c.shop ?? "—"}
                        {c.lastError && <div className="text-[11px] text-[#B91C1C]">Last error: {c.lastError}</div>}
                      </td>
                      <td>{c.status ? <Chip tone={/connect|active|ok|healthy/i.test(c.status) ? "green" : "amber"}>{humanise(c.status)}</Chip> : "—"}</td>
                      <td className="text-[12px]">
                        {[c.syncStock && "stock", c.syncPrices && "prices", c.sendTracking && "tracking"].filter(Boolean).join(", ") || "—"}
                      </td>
                      <td>{when(c.lastSyncAt)}</td>
                    </tr>
                  ))}
                </Table>
              )}
              <p className="mt-2 text-[12px] text-[#6B7280]">
                If a sync fails, the channel keeps its last known stock figure. Stock is never guessed.
              </p>
            </section>
          </>
        )}
      </TwoCol>
    </Shell>
  );
}
