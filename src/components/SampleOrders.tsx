import { Photo } from "./catalogue/Photo";
import { historyPhotos } from "@/lib/product-previews";
import Link from "next/link";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { humanise, money } from "@/lib/status";

export async function SampleOrders({ compact = false }: { compact?: boolean }) {
  const { user, orgIds, supabase } = await getViewer();
  if (!user || orgIds.length !== 1) return null;
  const { data, error } = await rpc(supabase, "list_my_dropship_sample_orders", {});
  const samples = [...(data ?? [])].sort((a,b) => b.created_at.localeCompare(a.created_at));
  const pending = (s: (typeof samples)[number]) => s.merchant_status === "awaiting_payment";
  const due = samples.filter(pending);
  if (compact && !error && !due.length) return null;
  const visible = compact ? due.slice(0, 1) : [...due, ...samples.filter(s => !pending(s))].slice(0, 3);
  const photos = await historyPhotos(supabase, visible.map(s => s.product_id), true);
  return (
    <section aria-label="Sample orders" className="my-4 rounded-xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">{compact && !error ? `Samples awaiting payment (${due.length})` : "Sample orders"}</h2>
        <Link href="/requests?path=sample" className="text-sm font-semibold text-indigo-800 hover:underline">All samples →</Link>
      </div>
      {error ? <p role="status">Sample history is unavailable. Try again from All samples.</p>
        : !samples.length ? <Link className="inline-block py-2 text-sm underline" href="/dropship-catalogue">Browse products for a sample</Link>
        : visible.map(s => (
          <Link key={s.store_order_id} href={`/dropship/orders/${encodeURIComponent(s.order_number)}`}
            className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-sm hover:underline">
            <span className="flex min-w-0 grow basis-48 items-center gap-2">
              <span className="size-12 shrink-0 overflow-hidden rounded-lg border border-line">
                <Photo src={photos.get(s.product_id) ?? ""} alt="" sizes="48px" className="h-full w-full object-contain" />
              </span>
              <span className="min-w-0 [overflow-wrap:anywhere]"><strong>{s.order_number}</strong><span className="line-clamp-2 text-[13px]">{s.title_snapshot}</span></span>
            </span>
            <span className={pending(s) ? "font-semibold text-amber-800" : "text-slate-600"}>{humanise(s.merchant_status)}</span>
            <strong>{money(s.total_cents, "USD")} →</strong>
          </Link>
        ))}
    </section>
  );
}
