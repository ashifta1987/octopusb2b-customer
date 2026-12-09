import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { TabStrip } from "./TabStrip";
import { getUser } from "@/lib/viewer";
import { getNavCounts } from "@/lib/counts";

export async function Shell({ children }: { children: React.ReactNode }) {
  // Both share the request's single auth call through React's cache().
  const [user, counts] = await Promise.all([getUser(), getNavCounts()]);

  return (
    <div className="flex min-h-screen">
      <Sidebar counts={counts} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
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
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
