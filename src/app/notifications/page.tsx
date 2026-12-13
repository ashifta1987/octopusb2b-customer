import type {Database} from "@/lib/database.types";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Shell } from "@/components/shell/Shell";
import { EmptyState, FilterTabs, LoadFailed, firstParam, withParams } from "@/components/catalogue/parts";
import { PageHead } from "@/components/detail";
import { SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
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

/** Only relative links stay inside the portal; anything else is shown without a link. */
function safeLink(link: string | null) {
  if(link==="/account/dropship/pushed") return "/dropship/pushed";
  return link && link.startsWith("/") && !link.startsWith("//") ? link : null;
}

async function markRead(id:string) {
  "use server";
  const {user,supabase}=await getViewer();
  if(!user) redirect("/sign-in?next=/notifications");
  const patch:Pick<Database["public"]["Tables"]["notifications"]["Update"],"read_at">={read_at:new Date().toISOString()};
  const table=supabase.from("notifications");
  // Generated computed fields narrow the SDK mutation generic to never.
  const update=table.update.bind(table) as unknown as (values:typeof patch)=>ReturnType<typeof table.update>;
  const {error}=await update(patch).eq("user_id",user.id).eq("id",id).is("read_at",null);
  if(error) redirect("/notifications?failed=1");
  revalidatePath("/notifications");
}
export default async function NotificationsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const tab = firstParam(sp.tab) ?? "unread";
  const { supabase, user } = await getViewer();
  const head = <PageHead title="Notifications" />;
  if (!user) return <Shell>{head}<SignInState what="your notifications" /></Shell>;

  // my_notifications() is typed (BRIEF §3C).
  const { data, error } = await rpc(supabase, "my_notifications");
  if (error) console.error("[notifications] my_notifications failed:", error.message);
  const all = data ?? [];
  const unread = all.filter((n) => !n.read_at);
  const rows = tab === "all" ? all : unread;

  return (
    <Shell>
      {head}
      {sp.failed && <p role="alert">Could not update this notification.</p>}
      <FilterTabs
        tabs={[
          { label: "Unread", href: withParams("/notifications", { tab: "unread" }), count: unread.length, on: tab !== "all" },
          { label: "All", href: withParams("/notifications", { tab: "all" }), count: all.length, on: tab === "all" },
        ]}
      />
      <div className="mt-4 max-w-[900px]">
        {error ? (
          <LoadFailed what="Your notifications" />
        ) : rows.length === 0 ? (
          <EmptyState title={tab === "all" ? "No notifications yet." : "You are all caught up."} />
        ) : (
          <ul className="rounded-card border border-line bg-white">
            {rows.map((n) => {
              const href = safeLink(n.link);
              return (
                <li key={n.id} className="flex items-start gap-3 border-b border-[#EEF0F4] p-4 last:border-0">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-primary"}`} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-heading">{n.title}</div>
                    {n.body && <div className="text-[12px] text-[#6B7280]">{n.body}</div>}
                    <div className="mt-0.5 text-[11px] text-[#6B7280]">
                      {ago(n.created_at)}
                      {n.service && ` · ${humanise(n.service)}`}
                    </div>
                  </div>
                  {!n.read_at && n.user_id===user.id && <form action={markRead.bind(null,n.id)}><button className="rounded border border-blue-200 px-2 py-1 text-xs font-semibold text-primary">Mark read</button></form>}
                  {href && (
                    <Link href={href} className="text-[12px] font-semibold text-primary">
                      Open
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-[12px] text-[#6B7280]">
          Personal notifications can be marked read. Shared company notices remain visible.{" "}
          <Link href="/settings" className="text-primary">
            Settings
          </Link>
        </p>
      </div>
    </Shell>
  );
}
