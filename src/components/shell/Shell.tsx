import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { TabStrip } from "./TabStrip";
import { getUser } from "@/lib/viewer";

export async function Shell({ children, signInHref }: { children: React.ReactNode; signInHref?: string }) {
  // Shares the request's single auth call with getViewer().
  const user = await getUser();

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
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
