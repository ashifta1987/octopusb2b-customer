import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { TabStrip } from "./TabStrip";
import { createClient } from "@/lib/supabase/server";

export async function Shell({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar email={data.user?.email} />
        <TabStrip />
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
