import { Shell } from "@/components/shell/Shell";
import { Chip, firstParam, withParams } from "@/components/catalogue/parts";
import { Card, Muted, PageHead, TwoCol, formatDate } from "@/components/detail";
import { ActionForm } from "@/components/forms";
import { SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import type { Database } from "@/lib/database.types";
import Link from "next/link";
import { giveFeedback, newChat, setOptOut } from "./actions";

export const dynamic = "force-dynamic";

type Session = Pick<Database["public"]["Views"]["assistant_session_mine_view"]["Row"], "id" | "title" | "last_message" | "last_message_at" | "started_at" | "status">;
type Message = Pick<Database["public"]["Tables"]["assistant_messages"]["Row"], "id" | "author" | "content" | "created_at">;
type Search = { [key: string]: string | string[] | undefined };

const btn =
  "inline-flex h-9 items-center rounded-button border border-[#CBD2DC] bg-white px-[13px] text-[13px] font-semibold text-[#374151] hover:bg-[#F8F9FB]";

export default async function OctoPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const selected = firstParam(sp.s);
  const { supabase, user } = await getViewer();

  const head = (
    <PageHead
      title="Octo"
      chips={
        <>
          <Chip tone="blue">Reads your account</Chip>
          <Chip tone="grey">Cannot move money</Chip>
        </>
      }
      actions={
        user && (
          <>
            <Link href="/support/new" className={btn}>
              Talk to a person
            </Link>
            <form action={newChat}>
              <button type="submit" className="inline-flex h-9 items-center rounded-button bg-primary px-[13px] text-[13px] font-semibold text-white hover:bg-primary-hover">
                New chat
              </button>
            </form>
          </>
        )
      }
    />
  );
  // Octo is open to every signed-in user, with or without a company (BRIEF §4).
  if (!user) return <Shell>{head}<SignInState what="Octo" /></Shell>;

  const [sessions, profile] = await Promise.all([
    supabase.from("assistant_session_mine_view").select("id, title, last_message, last_message_at, started_at, status")
      .order("last_message_at", { ascending: false, nullsFirst: false }).limit(20).returns<Session[]>(),
    supabase.from("profiles").select("assistant_history_opt_out").eq("id", user.id).maybeSingle()
      .returns<{ assistant_history_opt_out: boolean } | null>(),
  ]);
  if (sessions.error) console.error("[octo] sessions failed:", sessions.error.message);
  const active = (sessions.data ?? []).find((s) => s.id === selected) ?? (sessions.data ?? [])[0];

  const messages = active?.id
    ? await supabase.from("assistant_messages").select("id, author, content, created_at").eq("session_id", active.id)
        .eq("hidden_from_customer", false).order("created_at", { ascending: true }).returns<Message[]>()
    : { data: [] as Message[], error: null };
  if (messages.error) console.error("[octo] messages failed:", messages.error.message);
  const optedOut = profile.data?.assistant_history_opt_out ?? false;

  return (
    <Shell>
      {head}
      <TwoCol
        aside={
          <>
            <Card title="What Octo can do">
              <ul className="list-disc space-y-1 pl-4 text-[12px] text-[#374151]">
                <li>Find a product, a price tier or an HS code</li>
                <li>Tell you where an order or shipment stands</li>
                <li>Pull a document you are entitled to</li>
                <li>Explain a quote, a pool or a wallet charge</li>
              </ul>
            </Card>
            <Card title="What it will not do">
              <p className="text-[12px] leading-5 text-[#6B7280]">
                Octo is read-only. It cannot pay, place an order, join a pool, change an address or approve anything.
              </p>
            </Card>
            <Card title="Recent chats">
              {(sessions.data ?? []).length === 0 ? (
                <Muted>No chats yet.</Muted>
              ) : (
                <ul className="space-y-1.5 text-[13px]">
                  {(sessions.data ?? []).map((s) => (
                    <li key={s.id}>
                      <Link href={withParams("/octo", { s: s.id ?? undefined })} className={s.id === active?.id ? "font-semibold text-heading" : "text-primary"}>
                        {s.title ?? (s.last_message ? s.last_message.slice(0, 48) : `Chat, ${formatDate(s.started_at)}`)}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="Chat history">
              <form action={setOptOut} className="text-[12px] text-[#374151]">
                <input type="hidden" name="opt_out" value={optedOut ? "no" : "yes"} />
                <p className="mb-2 text-[#6B7280]">
                  {optedOut ? "Your chats are not kept after a session ends." : "Your chats are kept so you can come back to them."}
                </p>
                <button type="submit" className={btn}>
                  {optedOut ? "Keep my chat history" : "Do not keep my chat history"}
                </button>
              </form>
            </Card>
          </>
        }
      >
        <section className="flex min-h-[420px] flex-col rounded-card border border-line bg-white">
          <div className="flex-1 space-y-3 p-4">
            {!active ? (
              <Muted>Start a new chat to ask Octo about your orders, documents or the catalogue.</Muted>
            ) : (messages.data ?? []).length === 0 ? (
              <Muted>No messages in this chat yet.</Muted>
            ) : (
              (messages.data ?? []).map((m) => {
                const mine = m.author === "customer";
                return (
                  <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[75%] rounded-card px-3 py-2 text-[13px] ${mine ? "bg-primary text-white" : "bg-[#F1F3F7] text-heading"}`}>
                      <div className="whitespace-pre-wrap">{m.content}</div>
                      <div className={`mt-1 flex items-center gap-2 text-[10.5px] ${mine ? "text-white/70" : "text-[#6B7280]"}`}>
                        {new Date(m.created_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                        {!mine && (
                          <ActionForm action={giveFeedback} submit="Helpful" className="flex items-center gap-1">
                            <input type="hidden" name="message_id" value={m.id} />
                            <input type="hidden" name="thumbs" value="up" />
                          </ActionForm>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <div className="border-t border-line p-3">
            {/* STUB: there is no customer send-message function (GAPS #7). */}
            <div className="flex items-center gap-2">
              <input disabled placeholder="Messaging Octo from the portal is not switched on yet" className="h-9 flex-1 rounded-control border border-line bg-[#F8F9FB] px-2.5 text-[13px]" />
              <button disabled className="inline-flex h-9 items-center rounded-button bg-primary/40 px-[13px] text-[13px] font-semibold text-white">
                Send
              </button>
            </div>
          </div>
        </section>
      </TwoCol>
    </Shell>
  );
}
