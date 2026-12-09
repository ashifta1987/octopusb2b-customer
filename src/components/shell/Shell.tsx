import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { TabStrip } from "./TabStrip";
import { getUser } from "@/lib/viewer";

export async function Shell({ children }: { children: React.ReactNode }) {
  // Shares the request's single auth call with getViewer().
  const user = await getUser();

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar email={user?.email} />
        <TabStrip />
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
