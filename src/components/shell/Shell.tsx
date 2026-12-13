import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { TabStrip } from "./TabStrip";
import { getViewer } from "@/lib/viewer";

export async function Shell({ children, signInHref }: { children: React.ReactNode; signInHref?: string }) {
  // Shares the request's single auth call with getViewer().
  const {user,orgIds,supabase} = await getViewer();
  const membership = user && orgIds.length === 1 ? (await supabase.from("org_members").select("member_role").eq("user_id",user.id).eq("org_id",orgIds[0]).maybeSingle().returns<{member_role:string}|null>()).data : null;

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar uid={user?.id}
          role={membership?.member_role?.replaceAll("_"," ") ?? (orgIds.length>1 ? "Multiple companies" : undefined)}
          signInHref={signInHref}
          email={user?.email}
          // Google returns the picture on the identity; Supabase keeps it in
          // user_metadata. The key differs by provider, so both are tried.
          avatar={
            (user?.user_metadata?.avatar_url as string | undefined) ??
            (user?.user_metadata?.picture as string | undefined) ??
            null
          }
          name={(user?.user_metadata?.full_name as string | undefined) ?? null}
        />
        <TabStrip />
        <main className="customer-content mx-auto w-full max-w-[1600px] flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
