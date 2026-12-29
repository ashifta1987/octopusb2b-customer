import { BuilderBanner } from "@/components/store-builder/BuilderBanner";
import { ExpandableSection } from "@/components/ExpandableSection";
import { Guide } from "./Guide";
import {ProductLists} from "@/components/catalogue/Selection";
import {Suspense} from "react";
import Welcome from "./Welcome";
import Chat from "./Chat";
import type { Database } from "@/lib/database.types";
import Link from "next/link";
import { Shell } from "@/components/shell/Shell";
import Finder from "./Finder";
import { getViewer } from "@/lib/viewer";
import { humanise } from "@/lib/status";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ask Octo" };

const tasks = [
  [
    "Track shipments",
    "See the latest carrier update.",
    "/shipments",
  ],
  ["Request a quote", "Enter a product, quantity and destination.", "/rfq"],
  ["Review quotes", "Check offers before accepting.", "/quotes"],
  ["Invoices", "Find your billing documents.", "/invoices"],
  ["Shopify", "View setup and store settings.", "/integrations"],
  ["Track samples", "Check payment and delivery status.", "/requests?path=sample"],
];

async function Summary() {
  const { user, orgIds, supabase } = await getViewer();
  if (!user || orgIds.length !== 1) return null;
  const [waiting, orders] = await Promise.all([
    supabase
      .from("tickets")
      .select("id", { count: "exact", head: true })
      .eq("org_id", orgIds[0])
      .eq("status", "waiting_customer"),
    supabase
      .from("orders")
      .select("code,status")
      .eq("org_id", orgIds[0])
      .order("created_at", { ascending: false })
      .limit(3)
      .returns<
        Pick<Database["public"]["Tables"]["orders"]["Row"], "code" | "status">[]
      >(),
  ]);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Link
        href="/support?tab=you"
        className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950"
      >
        <h2 className="font-semibold">{waiting.count ? "Waiting for your reply" : "Support"}</h2>
        <p className="text-sm">
          {waiting.error || waiting.count == null
            ? "Check your tickets"
            : waiting.count + " support tickets"}{" "}
          →
        </p>
      </Link>
      <Link
        href="/orders"
        className="rounded-xl border border-teal-200 bg-teal-50 p-4 text-teal-950"
      >
        <h2 className="font-semibold">Latest wholesale orders</h2>
        {orders.data?.length ? (
          orders.data.map((row) => (
            <p className="text-sm" key={row.code}>
              {row.code} · {humanise(row.status)}
            </p>
          ))
        ) : (
          <p>View orders →</p>
        )}
      </Link>
    </div>
  );
}

export default async function Octo() {
  const { user,orgIds } = await getViewer();
  return (
    <Shell signInHref="/sign-in?next=/octo">
      <Finder guest={!user}><Suspense fallback={<p role="status">Loading chat…</p>}><Conversation /></Suspense></Finder>
      <section className="mx-auto max-w-5xl space-y-4 py-6">
        {user && <BuilderBanner />}
        {user&&<Guide scope={user.id+"."+orgIds.join(".")}/>}
        <ProductLists/>
        <Suspense fallback={null}><Summary /></Suspense>
        <ExpandableSection title="Quick links">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tasks.map(([title, description, href]) => (
            <Link
              key={href}
              href={href}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs hover:border-primary hover:shadow-sm"
            >
              <h3 className="flex justify-between gap-2 font-semibold text-navy">{title}<span aria-hidden="true" className="text-primary">→</span></h3>
              <p className="mt-1 text-sm text-slate-600">{description}</p>
            </Link>
          ))}
        </div>
        </ExpandableSection>
        <Link href="/support/new" className="inline-flex py-2 text-sm font-semibold text-primary hover:underline">Contact support →</Link>
      </section>
    </Shell>
  );
}

async function Conversation() {
  const { user, orgIds, supabase } = await getViewer();
  if (!user) return <Welcome guest />;
  if (orgIds.length !== 1)
    return (
      <>
      <Welcome guest={false} />
      <Link className="block p-4 text-center text-primary" href="/support/new">
        Contact support to confirm your company before chatting.
      </Link>
      </>
    );
  const { data } = await supabase
    .from("assistant_session_mine_view")
    .select("id,status")
    .eq("org_id", orgIds[0])
    .eq("customer_user_id", user.id)
    .neq("status", "closed")
    .gte("last_message_at", new Date(Date.now() - 3 * 86400000).toISOString())
    .order("last_message_at", { ascending: false })
    .limit(1)
    .returns<{ id: string; status: string }[]>()
    .maybeSingle();
  const history = data?.id
    ? await supabase
        .from("assistant_messages")
        .select("id,author,content")
        .eq("session_id", data.id)
        .order("created_at", { ascending: false })
        .limit(40)
    : null;
  return (
    <Chat
      key={user.id}
      initialId={data?.id ?? null}
      initialRows={history?.data?.reverse() ?? []}
      handedOff={data?.status === "human" || data?.status === "escalated"}
    />
  );
}
