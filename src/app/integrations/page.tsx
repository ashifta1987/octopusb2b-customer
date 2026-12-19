import {storeAddress, approvalUrl, wooReady} from "@/lib/woo-start";
import { ShopifyAdminLink } from "@/components/ShopifyAdminLink";
import {snapshot} from "@/lib/channel-snapshot";
import { ChannelName } from "@/components/ChannelName";
import { Shell, preloadShell } from "@/components/shell/Shell";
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
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone:"UTC" });
}

const groups = [
  { title: "Upcoming channels", note: "eBay remains in testing. Requests record interest only.", items: [["ebay","eBay"]] },
  { title: "Online stores", items: [["bigcommerce","BigCommerce"],["magento","Magento"],["opencart","OpenCart"],["prestashop","PrestaShop"],["salla","Salla"],["wix","Wix"],["zid","Zid"]] },
  { title: "Marketplaces and social commerce", items: [["amazon","Amazon"],["etsy","Etsy"],["lazada","Lazada"],["shopee","Shopee"],["tiktok_shop","TikTok Shop"],["walmart","Walmart"]] },
];
const marketplaces = groups.flatMap(group => group.items);
const fields = [["sync_stock", "Stock"], ["sync_prices", "Prices"], ["send_tracking", "Tracking"], ["cancel_on_store_cancel", "Cancel when the store cancels"]] as const;

async function startWoo(form:FormData) {
 "use server";
 const {user,supabase,orgIds}=await getViewer();
 if(!user||!orgIds.length) redirect("/sign-in?next=/integrations");
 const fail="/integrations?result=woo-failed#woocommerce";
 const store=storeAddress(String(form.get("store")??""));
 if(!store||form.get("confirm")!=="on")redirect("/integrations?result=woo-address#woocommerce");
 const {data:access,error}=await snapshot(supabase);
 if(error||!isObj(access)||access.setup!==true||!(await wooReady()))redirect(fail);
 const result=await rpc(supabase,"c2_connect_start",{p_platform:"woocommerce",p_shop_domain:store.host,p_store_url:store.base});
 if(result.error||!isObj(result.data)||typeof result.data.state!=="string")redirect(fail);
 const url=approvalUrl(store.base,result.data.state);
 if(!url)redirect(fail);
 redirect(url);
}
async function disconnectWoo(form:FormData) {
 "use server";
 const {user,supabase,orgIds}=await getViewer();
 const fail="/integrations?result=failed";
 if(!user||!orgIds.length||form.get("confirm")!=="on")redirect(fail);
 const {data,error}=await snapshot(supabase);
 const id=String(form.get("id"));
 if(error||!isObj(data)||data.setup!==true||!readDsChannels(data).connections.some(c=>c.id===id&&c.platform==="woocommerce"&&c.status!=="disconnected"))redirect(fail);
 const result=await rpc(supabase,"c1_connection_disconnect",{p_id:id,p_reason:"Disconnected by the merchant in My sales channels"});
 if(result.error)redirect(fail);
 revalidatePath("/integrations");
 redirect("/integrations?result=woo-off");
}
async function changeChannel(form: FormData) {
  "use server";
  const { user, supabase, orgIds } = await getViewer();
  if (!user || !orgIds.length) redirect("/sign-in?next=/integrations");
  const channel = String(form.get("channel"));
  const action = form.get("action");
  const fail = "/integrations?result=failed";
  const { data, error } = await snapshot(supabase);
  if (error || !isObj(data) || data.setup!==true) redirect(fail);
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

export default async function IntegrationsPage({searchParams}: {searchParams: Promise<{result?:string;shopify?:string;connect?:string;success?:string}>}) {
  preloadShell();
  const {result,shopify,connect,success} = await searchParams;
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
  const { data, error } = await snapshot(supabase);
  if (error) console.error("[integrations] ds_channels_page failed:", error.message);
  const { connections, storesUsed, storesLimit, planName } = readDsChannels(data);

  const edit=isObj(data)&&data.setup===true;
  const approval=edit&&!error&&await wooReady();
  const stats=isObj(data)&&isObj(data.activity)?data.activity:{};
  const issues=isObj(data)&&Array.isArray(data.issues)?data.issues.filter(isObj):[];
  const settings = isObj(data) && isObj(data.settings) ? data.settings : {};
  const waitlist = isObj(data) && Array.isArray(data.waitlist) ? data.waitlist : [];
  const existing = new Set(connections.map(c => c.platform));
  const active = new Set(connections.filter(c => c.status === "active").map(c => c.platform));
  return (
    <Shell>
      {head}
      {isObj(data) && data.limited === true && <p role="status" className="rounded-md bg-blue-50 p-3 text-sm">Read-only view. Detailed sync activity and channel changes are unavailable.</p>}
      {shopify === "mismatch" && <p role="alert">This store is not linked to the current company. Check your Octopus account before continuing.</p>}
      {shopify === "multiple" && <p role="status">You have several active stores. Review each store below. Other dashboard totals cover the whole company.</p>}
      {shopify === "unavailable" && <p role="alert">We could not verify the store. Reopen Octopus Dropship in Shopify to try again.</p>}
      {result === "saved" && <p role="status">Channel preferences saved.</p>}
      {result === "failed" && <p role="alert">Could not save. Check your setup permissions and plan or contact Support.</p>}
      {result==="woo-off"&&<p role="status">Store disconnected. Remove the Octopus API key and order webhooks in WooCommerce → Settings → Advanced.</p>}
      {connect==="woocommerce"&&<p role="status" className="my-3 rounded bg-blue-50 p-3">{success==="0"?"Store approval cancelled.":"Check the store status below. Approval is complete only when the connection shows Active. Refresh after the key check."}</p>}
      <nav aria-label="Commerce shortcuts" className="my-4 flex flex-wrap items-center gap-3 rounded-md border border-blue-200 bg-white p-3 text-sm font-semibold text-blue-900">
        <Link className="rounded bg-blue-900 px-3 py-2 text-white" href="/support/new?topic=channel">Request store setup</Link>
        <Link className="hover:underline" href="/dropship">Orders and listings</Link>
        <Link className="hover:underline" href="/dropship/pushed?tab=pricing">Pricing rules</Link>
        <Link className="hover:underline" href="/dropship/pushed">Listing issues</Link>
        <Link className="hover:underline" href="/dropship-catalogue">Browse products</Link>
      </nav>
        {error || !isObj(data) ? (
          <LoadFailed what="Your sales channels" />
        ) : (
          <>
            <section id="woocommerce" className="my-4 space-y-3 rounded-lg border border-blue-200 bg-white p-5 text-sm">
              <h2 className="text-base font-bold">WooCommerce</h2>
              <p>Approve the connection in your own store. HQ checks your company, setup access and plan. Only an active store can exchange listings, inventory, paid orders and tracking.</p>
              {result==="woo-failed"&&<p role="alert" className="text-red-800">Could not start approval. Check company verification, the store limit and whether the store belongs to another account.</p>}
              {result==="woo-address"&&<p role="alert">Enter a public HTTPS store address without login details, query parameters or a WordPress admin path.</p>}
              {approval?<form action={startWoo} className="grid max-w-xl gap-3">
                <label className="grid gap-1 font-semibold">Store address<input required name="store" maxLength={300} autoComplete="off" placeholder="https://shop.example.com" className="rounded border border-slate-300 px-3 py-2 font-normal" /></label>
                <label><input required type="checkbox" name="confirm"/> I manage this store and can approve read and write access for Octopus.</label>
                <button className="w-fit rounded bg-blue-900 px-4 py-2 font-semibold text-white">Continue to WooCommerce</button>
              </form>:<p className="font-medium">{edit?"Store approval is temporarily unavailable. Existing connections are shown below.":"A company owner or manager with setup permission must start the connection."}</p>}
              <p>Use your storefront address, including its subfolder if needed. Never enter a password or API key here.</p>
            </section>
            {!edit&&<p className="mb-3 rounded border border-blue-200 bg-blue-50 p-3 text-sm">View only. A team owner or manager can change channel preferences and waitlists.</p>}
            {connections.map(c=>{
              const v=stats[c.id??""];
              if(!isObj(v))return null;
              const problems=issues.filter(j=>j.connection===c.id).length;
              const time=(s:unknown)=>typeof s==="string"?when(s)+" UTC":"No record";
              return <section key={c.id} className="mb-4 rounded-md border border-blue-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="break-all text-sm font-bold text-heading">{c.shop||c.storeUrl||c.platform} · Sync activity</h2>
                  {problems>0&&<Link className="rounded bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900" href="/dropship/pushed">{problems} listing {problems===1?"issue":"issues"} · Review →</Link>}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-xs lg:grid-cols-4">
                  {Object.entries({"Linked products":String(v.linked),"Pending pushes":String(v.pending),"Store orders":String(v.orders),"Open channel tasks":String(v.tasks),"Last product push":time(v.last_push),"Last stock update":time(v.last_stock),"Last tracking sent":time(v.tracking),"Last store sync":time(c.lastSyncAt)}).map(([key,value])=><div key={key}><dt className="text-slate-600">{key}</dt><dd className="mt-1 font-semibold text-heading">{value}</dd></div>)}
                </dl>
                <div className="mt-3 flex flex-wrap gap-4 text-xs font-semibold text-primary"><Link href="/dropship/pushed?tab=linked">Linked products →</Link><Link href="/dropship">Order activity →</Link></div>
              </section>
            })}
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
                        <div><ShopifyAdminLink store={c} /></div>
                        {c.platform==="woocommerce"&&c.id&&edit&&c.status!=="disconnected"&&<details>
                          <summary className="cursor-pointer">Disconnect store</summary>
                          <form action={disconnectWoo} className="grid gap-2 p-2"><input type="hidden" name="id" value={c.id}/>
                          <label><input type="checkbox" required name="confirm"/> Stop updates and remove stored credentials for this store.</label>
                          <button className="rounded border border-red-700 px-2 py-1 text-red-800">Confirm disconnect</button></form>
                        </details>}
                        {c.platform==="shopify"&&c.status==="active"&&<p className="text-xs">Open Stock automation in Shopify for this store’s schedule and item status.</p>}
                        {c.lastError && <div className="text-[11px] text-[#B91C1C]">Connection needs review. Contact Support.</div>}
                      </td>
                      <td>{c.status ? <Chip tone={/^(connected|active|ok|healthy)$/i.test(c.status) ? "green" : "amber"}>{humanise(c.status)}</Chip> : "—"}</td>
                      <td className="text-[12px]">
                        {(() => {
                          const prefs = settings[c.platform ?? ""];
                          return isObj(prefs) ? fields.filter(([k]) => prefs[k] === true).map(([,label]) => label).join(", ") || "Off" : c.platform==="shopify"?"Stock (default)":"Not configured";
                        })()}
                      </td>
                      <td>{c.lastSyncAt ? when(c.lastSyncAt) : "No sync recorded"}</td>
                    </tr>
                  ))}
                </Table></div>
              )}
              {edit&&["shopify","woocommerce","ebay"].filter(id => active.has(id)).map(id => {
                const prefs = settings[id];
                return <details key={id} className="mt-4 rounded-md border border-blue-200 bg-white p-4">
                  <summary className="cursor-pointer font-semibold text-heading"><ChannelName id={id} label={id === "ebay" ? "eBay" : id}/> sync preferences</summary>
                  <p className="my-3 text-sm">{id==="shopify"?"Stock controls scheduled inventory updates for all Shopify stores. Turning it off leaves Shopify quantities unchanged and can cause overselling. A store paused in Shopify stays paused until you resume it there.":"Applies to all stores on this channel. Saving preferences does not start a sync."}</p>
                  <form action={changeChannel} className="grid gap-3 text-sm" key={JSON.stringify(prefs)}>
                    <input type="hidden" name="channel" value={id}/>
                    {fields.map(([key,label]) => <label key={key}><input type="checkbox" name={key} defaultChecked={isObj(prefs) ? prefs[key] === true : id==="shopify" && key==="sync_stock"}/> {label}</label>)}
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
                        {edit&&<button name="action" value={joined ? "leave" : "join"} aria-label={(joined ? "Leave waitlist for " : "Join waitlist for ") + label}
                          className={joined ? "rounded border border-slate-300 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50" : "rounded border border-blue-700 px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-50"}>
                          {joined ? "Leave waitlist" : "Join waitlist"}
                        </button>}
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
