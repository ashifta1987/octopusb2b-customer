import { LoginAlertBody } from "@/components/LoginTime";
import {alerts,defaults,type Alert} from "@/lib/alerts";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Shell, preloadShell } from "@/components/shell/Shell";
import { EmptyState, FilterTabs, Pager, pageParam, LoadFailed, firstParam, withParams } from "@/components/catalogue/parts";
import { PageHead } from "@/components/detail";
import { SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { portalHref } from "@/lib/mother-links";

import { humanise } from "@/lib/status";
import Link from "next/link";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };

function ago(iso: string) {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 60) return `${Math.max(1, mins)} min ago`;
  if (mins < 1440) return `${Math.round(mins / 60)} h ago`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

async function markRead(items:string[],target:string|null){
  "use server";
  const {user,supabase}=await getViewer();
  if(!user)redirect("/sign-in?next=/notifications");
  const {error}=await alerts(supabase).read(items);
  if(error)redirect("/notifications?failed=1");
  revalidatePath("/notifications");
  const next=portalHref(target);
  if(next)redirect(next);
}
async function save(form:FormData){
  "use server";
  const {user,supabase}=await getViewer();
  if(!user)redirect("/sign-in?next=/notifications");
  const {error}=await alerts(supabase).save(user.id,{personal:form.has("personal"),company:form.has("company"),support:form.has("support"),deadline_email:form.has("deadline_email"),review_email:form.has("review_email"),escalation_email:form.has("escalation_email")});
  revalidatePath("/notifications");
  redirect("/notifications?preferences="+(error?"failed":"saved")+"#preferences");
}
export default async function NotificationsPage({ searchParams }: { searchParams: Promise<Search> }) {
  preloadShell();
  const sp=await searchParams;
  const tab=firstParam(sp.tab)??"unread";
  const {supabase,user}=await getViewer();
  const head=<PageHead title="Notifications" actions={<a href="#preferences" className="text-sm font-semibold text-primary">Alert preferences</a>}/>;
  if(!user)return <Shell><PageHead title="Notifications"/><SignInState what="your notifications" /></Shell>;
  const api=alerts(supabase);
  const count=()=>api.feed().select("item",{head:true,count:"exact"});
  const counts=Promise.all([count(),count().is("read_at",null),count().eq("kind","support").is("read_at",null),api.prefs()]);
  const requested=pageParam(sp.page);
  const key=tab==="all"||tab==="support"?tab:"unread";
  function readPage(page:number){
    let query=api.feed().select("*");
    if(key!=="all")query=query.is("read_at",null);
    if(key==="support")query=query.eq("kind","support");
    return query.order("created_at",{ascending:false}).order("item").range(25*(page-1),25*page-1).returns<Alert[]>();
  }
  const [[all,unread,support,prefs],first]=await Promise.all([counts,requested===1?readPage(1):null]);
  const tabs=[{key:"unread",label:"Unread",count:unread.count??0},{key:"support",label:"Unread replies",count:support.count??0},{key:"all",label:"All",count:all.count??0}];
  const active=tabs.find(t=>t.key===tab)??tabs[0];
  const pages=Math.ceil(active.count/25);
  const page=Math.min(pageParam(sp.page),Math.max(1,pages));
  const result=first??await readPage(page);
  const rows=result.data??[];
  const ids=rows.filter(n=>!n.read_at).map(n=>n.item);
  const choices=prefs.data??defaults;
  return <Shell>{head}
    {sp.failed && <p role="alert">We couldn’t update your notifications. Try again.</p>}
    <FilterTabs tabs={tabs.map(t=>({...t,href:withParams("/notifications",{tab:t.key}),on:active.key===t.key}))}/>
    <div className="mt-4 max-w-[900px] space-y-4">
      {result.error||all.error||unread.error||support.error?<LoadFailed what="Your notifications"/>:!rows.length?
        <EmptyState title={active.key==="all"?"No notifications yet.":active.key==="support"?"No unread support replies.":"You are all caught up."}/>:<>
        {ids.length>0 && <form action={markRead.bind(null,ids,null)}><button className="rounded border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-primary">Mark this page as read ({ids.length})</button></form>}
        <ul className="rounded-card border border-line bg-white">
          {rows.map(n=>{
            const href=portalHref(n.link);
            const login = n.kind === "personal" && n.link === "/settings/security" &&
              ["New customer sign-in", "New sign-in to your account"].includes(n.title);
            return <li key={n.item} className={"flex flex-wrap items-center gap-3 border-b border-line p-4 last:border-0 "+(!n.read_at?"bg-blue-50":"")}>
              <div className="min-w-0 flex-[1_1_260px] break-words">
                <p className="text-xs text-slate-600">{!n.read_at && <strong className="text-primary">Unread · </strong>}{humanise(n.service||n.kind)} · {ago(n.created_at)}</p>
                <h2 className="mt-1 text-sm font-semibold text-heading">{login ? "New sign-in to your account" : n.title}</h2>
                {n.body && <p className="text-[13px] text-slate-700">{login ? <LoginAlertBody body={n.body}/> : n.body}</p>}
              </div>
              {!n.read_at && <form action={markRead.bind(null,[n.item],null)}><button className="rounded border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-primary">Mark read</button></form>}
              {href && (n.read_at?<Link href={href} className="text-sm text-primary">Open</Link>:<form action={markRead.bind(null,[n.item],href)}><button className="rounded bg-primary px-3 py-2 text-xs font-semibold text-white">Open</button></form>)}
            </li>
          })}
        </ul>
        <Pager page={page} pages={pages} hrefFor={p=>withParams("/notifications",{tab:active.key,page:p})}/>
      </>}
      <section id="preferences" className="rounded-card border border-line bg-white p-4">
        <h2 className="font-semibold text-heading">Pop-up alerts</h2>
        <p className="my-2 text-[13px] text-slate-600">Choose which updates show a pop-up. All updates still appear in your inbox and unread count.</p>
        {prefs.error?<LoadFailed what="Your preferences"/>:<form action={save}>
          {(["personal","company","support"] as const).map((k,i)=><label className="flex items-center gap-2 py-2 text-sm" key={k}><input type="checkbox" name={k} defaultChecked={choices[k]}/>{["Personal notifications","Company notices","Support replies"][i]}</label>)}
          <fieldset className="mt-4 border-t pt-3"><legend className="font-semibold text-heading">Email reminders</legend>
          <p className="mb-2 text-xs text-slate-600">We email your verified address when you need to act for your company. Clear a category and save to stop those reminders.</p>
          {(["deadline_email","review_email","escalation_email"] as const).map((k,i)=><label className="flex items-start gap-2 py-2 text-sm" key={k}><input type="checkbox" className="mt-1" name={k} defaultChecked={choices[k]}/>{["Owners · Quotes expiring within 48 hours, production due within three days or overdue","Reviewers · Purchase requests waiting 24 hours","Owners · Escalate purchases still pending after 48 hours"][i]}</label>)}
          </fieldset>
          <button className="mt-2 rounded bg-primary px-3 py-2 text-sm font-semibold text-white">Save preferences</button>
          {sp.preferences && <span role="status" className="ml-2 text-sm">{sp.preferences==="saved"?"Preferences saved.":"Could not save. Try again."}</span>}
        </form>}
      </section>
    </div>
  </Shell>;
}
