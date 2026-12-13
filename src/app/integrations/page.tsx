import { ChannelName } from "@/components/ChannelName";
import { Shell } from "@/components/shell/Shell";
import { Chip, EmptyState, LoadFailed } from "@/components/catalogue/parts";
import { Intro, PageHead, Table } from "@/components/detail";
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

const groups = [
  { title: "Upcoming channels", note: "WooCommerce and eBay are in testing. Live store connections are not available yet.", items: [["woocommerce","WooCommerce"],["ebay","eBay"]] },
  { title: "Online stores", items: [["bigcommerce","BigCommerce"],["magento","Magento"],["opencart","OpenCart"],["prestashop","PrestaShop"],["salla","Salla"],["wix","Wix"],["zid","Zid"]] },
  { title: "Marketplaces and social commerce", items: [["amazon","Amazon"],["etsy","Etsy"],["lazada","Lazada"],["shopee","Shopee"],["tiktok_shop","TikTok Shop"],["walmart","Walmart"]] },
];
const marketplaces = groups.flatMap(group => group.items);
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
  } else if (!readDsChannels(data).connections.some(c => c.platform === channel) && marketplaces.some(([id]) => id === channel) && (action === "join" || action === "leave")) {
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
        Manage your stores, see upcoming integrations and request channels for your business.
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
  const existing = new Set(connections.map(c => c.platform));
  const active = new Set(connections.filter(c => c.status === "active").map(c => c.platform));
  return (
    <Shell>
      {head}
      {result === "saved" && <p role="status">Channel preferences saved.</p>}
      {result === "failed" && <p role="alert">Could not save. Check your setup permissions and plan or contact Support.</p>}
      <nav aria-label="Commerce shortcuts" className="my-4 flex flex-wrap items-center gap-3 rounded-md border border-blue-200 bg-white p-3 text-sm font-semibold text-blue-900">
        <Link className="rounded bg-blue-900 px-3 py-2 text-white" href="/support/new?topic=channel">Request store setup</Link>
        <Link className="hover:underline" href="/dropship">Orders and listings</Link>
        <Link className="hover:underline" href="/dropship/pushed?tab=pricing">Pricing rules</Link>
        <Link className="hover:underline" href="/dropship/pushed">Failed pushes</Link>
        <Link className="hover:underline" href="/dropship-catalogue">Browse products</Link>
      </nav>
        {error ? (
          <LoadFailed what="Your sales channels" />
        ) : (
          <>
            <section>
              <div className="mb-2 flex items-baseline justify-between">
                <h2 className="text-[14px] font-[650] text-heading">Your stores</h2>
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
                <div className="overflow-x-auto"><Table
                  caption="Connected sales channels"
                  head={[{ label: "Channel" }, { label: "Store" }, { label: "Status" }, { label: "Sync preferences" }, { label: "Last sync" }]}
                >
                  {connections.map((c, i) => (
                    <tr key={i}>
                      <td className="font-semibold text-heading"><ChannelName id={c.platform} label={c.platform ? humanise(c.platform) : "—"}/></td>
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
                </Table></div>
              )}
              {["shopify","woocommerce","ebay"].filter(id => active.has(id)).map(id => {
                const prefs = settings[id];
                return <details key={id} className="mt-4 rounded-md border border-blue-200 bg-white p-4">
                  <summary className="cursor-pointer font-semibold text-heading"><ChannelName id={id} label={id === "ebay" ? "eBay" : id}/> sync preferences</summary>
                  <p className="my-3 text-sm">Applies to all stores on this channel. Saving preferences does not start a sync.</p>
                  <form action={changeChannel} className="grid gap-3 text-sm" key={JSON.stringify(prefs)}>
                    <input type="hidden" name="channel" value={id}/>
                    {fields.map(([key,label]) => <label key={key}><input type="checkbox" name={key} defaultChecked={isObj(prefs) && prefs[key] === true}/> {label}</label>)}
                    <button className="w-fit rounded bg-blue-800 px-4 py-2 text-white" name="action" value="save">Save preferences</button>
                  </form>
                </details>;
              })}
              <p className="mt-3 text-xs text-slate-600">Store setup and channel changes require the appropriate account permissions.</p>
            </section>
            {groups.map(({title,note,items},index) => {
              const visible = items.filter(([id]) => !existing.has(id));
              if (!visible.length) return null;
              return <section key={title} className="mt-6">
                <h2 className="flex items-center gap-2 rounded-t-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-bold text-blue-950">
                  {title} <span className="rounded bg-blue-900 px-2 py-0.5 text-xs text-white">{visible.length}</span>
                </h2>
                <div className="rounded-b-md border border-t-0 border-blue-200 bg-white p-4">
                  <p className="mb-3 text-sm text-slate-600">{note ?? "Request only. These channels have no confirmed launch date."}</p>
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {visible.map(([id,label]) => {
                      const joined = waitlist.includes(id);
                      return <form key={id} action={changeChannel} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 p-3">
                        <input type="hidden" name="channel" value={id}/>
                        <div>
                          <h3 className="text-sm font-semibold text-blue-950"><ChannelName id={id} label={label}/></h3>
                          <p className="mt-1 text-xs text-slate-600">{joined ? "On your waitlist" : index === 0 ? "In testing" : "Request only"}</p>
                        </div>
                        <button name="action" value={joined ? "leave" : "join"} aria-label={(joined ? "Leave waitlist for " : "Join waitlist for ") + label}
                          className={joined ? "rounded border border-slate-300 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50" : "rounded border border-blue-700 px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-50"}>
                          {joined ? "Leave waitlist" : "Join waitlist"}
                        </button>
                      </form>;
                    })}
                  </div>
                </div>
              </section>;
            })}
            <p className="mt-4 text-sm text-slate-600">Joining a waitlist records interest only. No store data is shared. <Link className="font-semibold text-blue-800 underline" href="/support/new?topic=channel">Suggest another channel</Link></p>
          </>
        )}

    </Shell>
  );
}
