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

  // ds_channels_page returns Json (guessed keys, G4).
  const { data, error } = await rpc(supabase, "ds_channels_page");
  if (error) console.error("[integrations] ds_channels_page failed:", error.message);
  const { channels, log } = readDsChannels(data);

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
              <h2 className="mb-2 text-[14px] font-[650] text-heading">Sales channels</h2>
              {channels.length === 0 ? (
                <EmptyState
                  title="No channels connected yet."
                  body="Connect your store and products, orders and tracking sync both ways."
                  action={{ label: "Ask Support to connect", href: "/support/new?topic=channel" }}
                />
              ) : (
                <Table caption="Connected sales channels" head={[{ label: "Channel" }, { label: "Store" }, { label: "Status" }, { label: "Last sync" }]}>
                  {channels.map((c, i) => (
                    <tr key={i}>
                      <td className="font-semibold text-heading">{c.name ? humanise(c.name) : "—"}</td>
                      <td>{c.store ?? "—"}</td>
                      <td>{c.status ? <Chip tone={/connect|active|ok|healthy/i.test(c.status) ? "green" : "amber"}>{humanise(c.status)}</Chip> : "—"}</td>
                      <td>{when(c.lastSync)}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </section>
            <section>
              <h2 className="mb-2 text-[14px] font-[650] text-heading">Recent sync activity</h2>
              {log.length === 0 ? (
                <p className="text-[12px] text-[#6B7280]">No sync activity to show.</p>
              ) : (
                <Table caption="Sync events between Octopus and your channels" head={[{ label: "When" }, { label: "Channel" }, { label: "What" }, { label: "Result" }]}>
                  {log.map((l, i) => (
                    <tr key={i}>
                      <td>{when(l.at)}</td>
                      <td>{l.channel ? humanise(l.channel) : "—"}</td>
                      <td>{l.what ?? "—"}</td>
                      <td>{l.result ? <Chip tone={/ok|success|done/i.test(l.result) ? "green" : "red"}>{humanise(l.result)}</Chip> : "—"}</td>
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
