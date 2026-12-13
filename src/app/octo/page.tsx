import Chat from "./Chat";
import type { Database } from "@/lib/database.types";
import Link from "next/link";
import { Shell } from "@/components/shell/Shell";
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
  [
    "Ask a person",
    "Open a support ticket for your account team.",
    "/support/new",
  ],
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

export default function Octo() {
  return (
    <Shell>
      <section className="mx-auto max-w-5xl space-y-5">
        <header className="rounded-xl bg-navy p-6 text-white">
          <h1 className="text-2xl font-bold">Ask Octo</h1>
          <p className="my-3 text-sm">
            Get help with orders, sourcing and shipping. Keep passwords, bank
            details and verification codes out of chat.
          </p>
        </header>
        <Conversation />
        <Summary />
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
    </Shell>
  );
}

async function Conversation() {
  const { user, orgIds, supabase } = await getViewer();
  if (!user)
    return (
      <Link
        className="block font-semibold text-primary"
        href="/sign-in?next=/octo"
      >
        Sign in to chat with Octo →
      </Link>
    );
  if (orgIds.length !== 1)
    return (
      <Link href="/support/new">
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
