import { Shell } from "@/components/shell/Shell";
import { Chip, EmptyState, LoadFailed } from "@/components/catalogue/parts";
import { Card, Intro, PageHead, Table, TwoCol } from "@/components/detail";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { humanise } from "@/lib/status";
import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isObj, readDsChannels } from "@/lib/untyped";

export const dynamic = "force-dynamic";

function when(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

const marketplaces = [["woocommerce", "WooCommerce"], ["ebay", "eBay"]] as const;
const fields = [["sync_stock", "Stock"], ["sync_prices", "Prices"], ["send_tracking", "Tracking"], ["cancel_on_store_cancel", "Cancel when the store cancels"]] as const;

async function changeChannel(form: FormData) {
  "use server";
  const { user, supabase, orgIds } = await getViewer();
  if (!user || !orgIds.length) redirect("/sign-in?next=/integrations");
  const channel = String(form.get("channel"));
  const action = form.get("action");
  const fail = "/integrations?result=failed";
  const { data, error } = await rpc(supabase, "ds_channels_page");
  if (error || !isObj(data)) redirect(fail);
  const connected = readDsChannels(data).connections.some(c => c.platform === channel && c.status === "active");
  if (action === "save" && connected && ["shopify","woocommerce","ebay"].includes(channel)) {
    const p = Object.fromEntries(fields.map(([key]) => [key, form.get(key) === "on"]));
    const saved = await rpc(supabase,"ds_channel_settings_save",{p_channel:channel,p});
    if (saved.error) redirect(fail);
  } else if (!connected && marketplaces.some(([id]) => id === channel) && (action === "join" || action === "leave")) {
    const saved = await rpc(supabase,"ds_channel_waitlist",{p_channel:channel,p_join:action === "join"});
    if (saved.error) redirect(fail);
  } else redirect(fail);
  revalidatePath("/integrations");
  redirect("/integrations?result=saved");
}

export default async function IntegrationsPage({searchParams}: {searchParams: Promise<{result?:string}>}) {
  const {result} = await searchParams;
  const { supabase, user, orgIds } = await getViewer();
  const head = (
    <>
      <PageHead title="My sales channels" />
      <Intro>
        Review your connected stores and manage how Octopus Commerce handles each sales channel.
      </Intro>
    </>
  );
  const gate = gateState(user, orgIds, "your sales channels", "Sales channels");
  if (gate) return <Shell>{head}{gate}</Shell>;

  // ds_channels_page returns Json (keys confirmed, BRIEF §3c).
  const { data, error } = await rpc(supabase, "ds_channels_page");
  if (error) console.error("[integrations] ds_channels_page failed:", error.message);
  const { connections, storesUsed, storesLimit, planName } = readDsChannels(data);

  const settings = isObj(data) && isObj(data.settings) ? data.settings : {};
  const waitlist = isObj(data) && Array.isArray(data.waitlist) ? data.waitlist : [];
  const active = new Set(connections.filter(c => c.status === "active").map(c => c.platform));
  return (
    <Shell>
      {head}
      {result === "saved" && <p role="status">Channel preferences saved.</p>}
      {result === "failed" && <p role="alert">Could not save. Check your setup permissions and plan or contact Support.</p>}
      <TwoCol
        aside={
          <>
            <Card title="Who can change this">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Only an owner can connect or disconnect a channel. Buyers and finance can see this page but not change it.
              </p>
            </Card>
            <Card title="Octopus Commerce">
              <div className="grid gap-3 text-sm text-primary">
                <Link href="/dropship">Store orders and listings</Link>
                <Link href="/dropship-catalogue">Browse products</Link>
                <Link href="/support/new?topic=channel">Request store setup</Link>
              </div>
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
                  body="Request store setup to get started."
                  action={{ label: "Ask Support to connect", href: "/support/new?topic=channel" }}
                />
              ) : (
                <Table
                  caption="Connected sales channels"
                  head={[{ label: "Channel" }, { label: "Store" }, { label: "Status" }, { label: "Sync preferences" }, { label: "Last sync" }]}
                >
                  {connections.map((c, i) => (
                    <tr key={i}>
                      <td className="font-semibold text-heading">{c.platform ? humanise(c.platform) : "—"}</td>
                      <td>
                        {c.storeUrl ?? c.shop ?? "—"}
                        {c.lastError && <div className="text-[11px] text-[#B91C1C]">Last error: {c.lastError}</div>}
                      </td>
                      <td>{c.status ? <Chip tone={/^(connected|active|ok|healthy)$/i.test(c.status) ? "green" : "amber"}>{humanise(c.status)}</Chip> : "—"}</td>
                      <td className="text-[12px]">
                        {(() => {
                          const prefs = settings[c.platform ?? ""];
                          return isObj(prefs) ? fields.slice(0,3).filter(([k]) => prefs[k] === true).map(([,label]) => label).join(", ") || "Off" : "Not configured";
                        })()}
                      </td>
                      <td>{c.lastSyncAt ? when(c.lastSyncAt) : "No sync recorded"}</td>
                    </tr>
                  ))}
                </Table>
              )}
              {["shopify","woocommerce","ebay"].filter(id => active.has(id)).map(id => {
                const prefs = settings[id];
                return <details key={id} className="mt-4 rounded-md border border-blue-200 bg-white p-4">
                  <summary className="cursor-pointer font-semibold text-heading">{id === "shopify" ? "Shopify" : marketplaces.find(([key])=>key===id)?.[1]} sync preferences</summary>
                  <p className="my-3 text-sm">Applies to all stores on this channel. Saving preferences does not start a sync.</p>
                  <form action={changeChannel} className="grid gap-3 text-sm" key={JSON.stringify(prefs)}>
                    <input type="hidden" name="channel" value={id}/>
                    {fields.map(([key,label]) => <label key={key}><input type="checkbox" name={key} defaultChecked={isObj(prefs) && prefs[key] === true}/> {label}</label>)}
                    <button className="w-fit rounded bg-blue-800 px-4 py-2 text-white" name="action" value="save">Save preferences</button>
                  </form>
                </details>;
              })}
              {marketplaces.some(([id]) => !active.has(id)) && <div className="mt-5">
                <h2 className="font-semibold text-heading">Upcoming marketplaces</h2>
                <p className="my-2 text-sm">Joining the waitlist does not connect a store or transfer orders.</p>
                {marketplaces.filter(([id]) => !active.has(id)).map(([id,label]) =>
                  <form action={changeChannel} key={id} className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 py-3 text-sm">
                    <input type="hidden" name="channel" value={id}/>
                    <strong>{label}{waitlist.includes(id) ? " · Waitlisted" : ""}</strong>
                    <button className="rounded border border-blue-700 px-3 py-2 text-blue-800" name="action" value={waitlist.includes(id) ? "leave" : "join"}>{waitlist.includes(id) ? "Leave waitlist" : "Join waitlist"}</button>
                  </form>)}
              </div>}
            </section>
          </>
        )}
      </TwoCol>
    </Shell>
  );
}
