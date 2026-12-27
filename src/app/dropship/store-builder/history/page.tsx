import { Shell, preloadShell } from "@/components/shell/Shell";
import { DesignHistory } from "@/components/store-builder/DesignHistory";
import { designHistory } from "./actions";
export const dynamic = "force-dynamic";
export default async function HistoryPage() {
  preloadShell();
  return (
    <Shell>
      <DesignHistory initial={await designHistory()} />
    </Shell>
  );
}
