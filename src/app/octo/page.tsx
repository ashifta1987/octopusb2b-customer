import Chat from "./Chat";
import type { Database } from "@/lib/database.types";
import Link from "next/link";
import { TopBar } from "@/components/shell/TopBar";
import Finder from "./Finder";
import { getViewer } from "@/lib/viewer";
import { humanise } from "@/lib/status";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ask Octo" };

const tasks = [
  [
    "Track my shipment",
    "See the latest recorded carrier status.",
    "/shipments",
  ],
  ["Get a quotation", "Share your product, destination and quantity.", "/rfq"],
  ["Review my quotes", "Check offers before accepting.", "/quotes"],
  ["View my invoices", "Find billing documents for your account.", "/invoices"],
  ["Connect my store", "Manage Shopify and sales channels.", "/integrations"],
  ["Review my orders", "Check your order details and status.", "/orders"],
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
        <h2 className="font-semibold">Waiting for your reply</h2>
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
        <h2 className="font-semibold">Latest orders</h2>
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
  const { user } = await getViewer();
  const profile = user?.user_metadata;
  return (
    <div className="min-h-screen bg-page">
      <TopBar home email={user?.email} name={profile?.full_name}
        avatar={profile?.avatar_url ?? profile?.picture} signInHref="/sign-in?next=/octo" />
      <nav aria-label="Customer portal" className="flex items-center gap-6 overflow-x-auto whitespace-nowrap bg-white px-5 py-3 text-sm font-medium text-heading">
        <Link href="/octo" aria-current="page" className="font-bold text-primary">Ask Octo</Link>
        <Link href="/dashboard">Dashboard</Link>
        <Link href="/products">Sourcing catalogue</Link>
        <Link href="/orders">Orders</Link>
        <Link href="/quotes">Quotes</Link>
        <Link className="ml-auto" href="/search">Search account</Link>
        <Link href="/support">Help centre</Link>
      </nav>
      <main>
        <Finder guest={!user}><Conversation /></Finder>
        <section className="mx-auto max-w-5xl space-y-5 px-5 py-8">
          <Summary />
          <h2 className="text-lg font-bold text-heading">What do you need help with?</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tasks.map(([title, description, href]) => (
              <Link
                key={href}
                href={href}
                className="rounded-xl border border-line bg-white p-4 hover:border-primary"
              >
                <h2 className="font-semibold text-primary">{title} →</h2>
                <p className="mt-1 text-sm text-slate-600">{description}</p>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

async function Conversation() {
  const { user, orgIds, supabase } = await getViewer();
  if (!user)
    return (
      <p className="p-10 text-center text-lg text-heading">
        Sign in to ask Octo about sourcing, quotes and orders.
      </p>
    );
  if (orgIds.length !== 1)
    return (
      <Link className="block p-10 text-center text-primary" href="/support/new">
        Contact support to confirm your company before chatting.
      </Link>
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
