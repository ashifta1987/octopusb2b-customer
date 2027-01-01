import { SetupGuide } from "./SetupGuide";
import { ShopifyAdminLink } from "@/components/ShopifyAdminLink";
import {snapshot} from "@/lib/channel-snapshot";
import { Shell, preloadShell } from "@/components/shell/Shell";
import { Chip, LoadFailed } from "@/components/catalogue/parts";
import { PageHead } from "@/components/detail";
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

const fields = [["sync_stock", "Stock"], ["sync_prices", "Prices"], ["send_tracking", "Tracking"], ["cancel_on_store_cancel", "Cancel when the store cancels"]] as const;

async function changeChannel(form: FormData) {
  "use server";
  const { user, supabase, orgIds } = await getViewer();
  if (!user || !orgIds.length) redirect("/sign-in?next=/integrations");
  const channel = "shopify";
  const action = form.get("action");
  const fail = "/integrations?result=failed";
  const { data, error } = await snapshot(supabase);
  if (error || !isObj(data) || data.setup!==true) redirect(fail);
  const connected = readDsChannels(data).connections.some(c => c.platform === channel && c.status === "active");
  if (action === "save" && connected) {
    const p = Object.fromEntries(fields.map(([key]) => [key, form.get(key) === "on"]));
    const saved = await rpc(supabase,"ds_channel_settings_save",{p_channel:channel,p});
    if (saved.error) redirect(fail);
  } else redirect(fail);
  revalidatePath("/integrations");
  redirect("/integrations?result=saved");
}

export default async function IntegrationsPage({searchParams}: {searchParams: Promise<{result?:string;shopify?:string}>}) {
  preloadShell();
  const {result,shopify} = await searchParams;
  const { supabase, user, orgIds } = await getViewer();
  const head = <PageHead title="Dropship via Shopify" />;
  const gate = gateState(user, orgIds, "your Shopify stores", "Shopify");
  if (gate) return <Shell>{head}{gate}</Shell>;

  const { data, error } = await snapshot(supabase);
  const { connections, storesUsed, storesLimit, planName } = readDsChannels(data);
  const stores = connections.filter(c => c.platform === "shopify");
  const edit = isObj(data) && data.setup === true;
  const stats = isObj(data) && isObj(data.activity) ? data.activity : {};
  const issues = isObj(data) && Array.isArray(data.issues) ? data.issues.filter(isObj) : [];
  const prefs = isObj(data) && isObj(data.settings) ? data.settings.shopify : null;
  const active = !error && isObj(data) && stores.some(store => store.status === "active");
  const guide = (
      <section className="my-4 grid min-w-0 items-center gap-5 rounded-2xl border border-blue-100 bg-white p-3 sm:p-5 xl:grid-cols-[.85fr_1.15fr]">
        <div className="min-w-0">
          <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1.5 text-sm font-semibold text-blue-800">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-blue-600" />New installations are currently unavailable
          </p>
          <h2 className="text-2xl font-bold text-heading">Octopus Dropship</h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">Choose products, set your prices and send drafts to your Shopify store.</p>
          <p className="mt-3 text-sm leading-6 text-slate-600">If you already installed Octopus Dropship, open it from Apps in Shopify Admin. For a new store, contact support about availability.</p>
          <Link href="/support/new?topic=channel" className="mt-2 inline-flex items-center py-2 text-sm font-semibold text-blue-800 underline">Get setup help</Link>
        </div>
        <div className="min-w-0">
          <SetupGuide />
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer font-semibold text-blue-800">Shopify setup guide</summary>
            <ol className="mt-2 list-decimal space-y-2 pl-5 leading-5">
              <li>When installation is available, open the Octopus Dropship listing using the link from OctopusB2B.</li>
              <li>Check the app name, store, permissions and charges before installing. If you can’t find the listing, ask us for help.</li>
              <li>Open the app in Shopify and follow the prompts to link the right OctopusB2B company.</li>
              <li>Choose a product. Check its variants, shipping cost and selling price in your import list.</li>
              <li>Choose Draft to keep it hidden. Preview it in Shopify before you publish.</li>
            </ol>
          </details>
        </div>
      </section>
  );
  const enabled = (key:string) => isObj(prefs) ? prefs[key] === true : key === "sync_stock";
  return (
    <Shell>
      <Link href="/dropshipping" className="inline-flex min-h-11 items-center font-semibold text-blue-800">← Dropshipping</Link>
      {head}
      {shopify === "mismatch" && <p role="alert">This store is not linked to the current company. Check your Octopus account before continuing.</p>}
      {shopify === "multiple" && <p role="status">You have several active stores. Review each store below. Other dashboard totals cover the whole company.</p>}
      {shopify === "unavailable" && <p role="alert">We could not verify the store. Reopen Octopus Dropship in Shopify to try again.</p>}
      {result === "saved" && <p role="status">Shopify preferences saved.</p>}
      {result === "failed" && <p role="alert">Could not save. Check your setup permissions and plan or contact Support.</p>}
      {!active && !error && isObj(data) && guide}
      {error || !isObj(data) ? <LoadFailed what="Your Shopify stores" /> : <>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-heading">Your Shopify stores</h2>
          {storesUsed != null && storesLimit != null && <span className="text-sm text-slate-600">
            {storesUsed} of {storesLimit} stores{planName ? ' on ' + planName : ''}
          </span>}
        </div>
        {!stores.length && <p className="rounded-xl border border-blue-100 bg-white p-4 text-sm">No Shopify stores connected yet.</p>}
        {stores.map((store, i) => {
          const v = stats[store.id ?? ""];
          const problems = issues.filter(j => j.connection === store.id).length;
          const time = (value:unknown) => typeof value === "string" ? when(value) + " UTC" : "No record";
          return <section key={store.id ?? i} className="mb-3 min-w-0 rounded-xl border border-blue-100 bg-white p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="mb-2 font-bold text-heading [overflow-wrap:anywhere]">{store.shop || store.storeUrl || "Shopify"}</h3>
                {store.status && <Chip tone={store.status === "active" ? "green" : "amber"}>{humanise(store.status)}</Chip>}
              </div>
              <ShopifyAdminLink store={store}/>
            </div>
            <p className="mt-2 text-slate-600">Last sync · {time(store.lastSyncAt)}</p>
            {store.lastError && <p role="alert">Check your store connection or contact support.</p>}
            {!!problems && <Link href="/dropship/pushed?tab=issues" className="font-semibold text-blue-800 underline">Review listing issues ({problems})</Link>}
            {isObj(v) && <details className="mt-3 border-t border-slate-100 pt-3">
              <summary className="cursor-pointer font-semibold">Sync activity</summary>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {Object.entries({"Linked products":v.linked,"Pending updates":v.pending,"Store orders":v.orders,"Open tasks":v.tasks,"Last product update":time(v.last_push),"Last stock update":time(v.last_stock),"Last tracking update":time(v.tracking)})
                  .map(([label,value]) => <div key={label}><dt className="text-slate-600">{label}</dt><dd>{String(value ?? "—")}</dd></div>)}
              </dl>
            </details>}
          </section>;
        })}
        {active && <>
          <section aria-label="Shopify publishing" className="my-4 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-950">
            <h2 className="text-base font-bold">From product to Shopify draft</h2>
            <ol className="mt-3 grid gap-3 sm:grid-cols-3">
              <li><Link className="inline-flex min-h-11 items-center font-semibold underline" href="/dropshipping?channel=shopify">1. Choose products</Link><p>Check stock and delivery, then save items to My Products.</p></li>
              <li><Link className="inline-flex min-h-11 items-center font-semibold underline" href="/dropship/pushed?tab=pricing">2. Review pricing</Link><p>Check your market, currency, minimum margin and rounding.</p></li>
              <li><Link className="inline-flex min-h-11 items-center font-semibold underline" href="/dropship/pushed?tab=import">3. Review My Products</Link><p>Open the correct Shopify store. Check variants and prices in Draft before choosing Active.</p></li>
            </ol>
          </section>
          <nav aria-label="Shopify tools" className="my-4 flex flex-wrap gap-2 text-sm font-semibold text-blue-800 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:rounded-lg [&_a]:bg-blue-50 [&_a]:px-3">
            <Link href="/dropship/pushed?tab=issues">Listing issues</Link>
            <Link href="/dropship/pushed?tab=linked">Linked products</Link>
            <Link href="/dropship?view=activity#orders">Orders</Link>
          </nav>
          <details className="rounded-xl border border-blue-100 bg-white p-4">
            <summary className="cursor-pointer font-semibold">Shopify sync settings</summary>
            <p className="my-3 text-sm">These settings apply to all your Shopify stores. Turning off stock updates can lead to overselling. Resume paused stores in Shopify.</p>
            {edit ? <form action={changeChannel} className="grid gap-3 text-sm" key={JSON.stringify(prefs)}>
              {fields.map(([key,label]) => <label key={key} className="flex items-center gap-2"><input type="checkbox" name={key} defaultChecked={enabled(key)}/> {label}</label>)}
              <button className="w-fit rounded bg-blue-800 px-4 py-2 text-white" name="action" value="save">Save settings</button>
            </form> : <p className="text-sm">View only · {fields.filter(([k]) => enabled(k)).map(([,label]) => label).join(", ") || "Sync off"}</p>}
          </details>
          <details className="my-4 rounded-xl border border-blue-100 bg-white p-4"><summary className="cursor-pointer font-semibold">Installation and setup help</summary>{guide}</details>
        </>}
      </>}
    </Shell>
  );
}
