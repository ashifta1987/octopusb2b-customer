import Link from "next/link";
import type { PublicStore } from "@/lib/store-builder";
import { StoreView } from "./StoreView";

export function StorePreview({ store, countryLabel }: { store: PublicStore | null; countryLabel: string }) {
  return <>
    <aside className="flex flex-wrap items-center justify-between gap-2 bg-navy px-5 py-2 text-sm text-white">
      <span>Store preview. Only your team can see it.</span>
      <Link href="/dropship/store-builder" className="inline-flex min-h-10 items-center font-semibold underline">Back to store builder</Link>
    </aside>
    {store ? <StoreView store={store} countryLabel={countryLabel} /> : <p className="p-8 text-center">This store is not published.</p>}
  </>;
}
