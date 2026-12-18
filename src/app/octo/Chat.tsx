"use client";

import { useState, useRef, useEffect, type KeyboardEvent } from "react";
import { send } from "./send";
import { OctoAvatar } from "@/components/OctoBanner";

type Row = { id: string; author: string; content: string };

const NAMES: Record<string, string> = {
  customer: "You",
  staff: "Account team",
  bot: "Octo",
  system: "Update",
};

const STARTERS: [string, string][] = [
  ["📦 Track a shipment", "Can you help me track shipment "],
  ["💬 Request a quote", "I need a quote for "],
  ["🔍 Find a product", "Help me source "],
  ["🛒 Start dropshipping", "How do I start dropshipping "],
];

function Sender({ author }: { author: string }) {
  if (author === "customer") return null;
  if (author === "bot") return <OctoAvatar className="size-8" />;
  return (
    <span
      aria-hidden="true"
      className={
        "flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold " +
        (author === "staff" ? "bg-teal-600 text-white" : "bg-slate-200 text-slate-600")
      }
    >
      {author === "staff" ? "AT" : "i"}
    </span>
  );
}

function Bubble({ row }: { row: Row }) {
  if (row.author === "system")
    return (
      <div className="flex justify-center">
        <p className="max-w-[90%] rounded-full bg-slate-100 px-4 py-1.5 text-center text-xs text-slate-600">
          {row.content}
        </p>
      </div>
    );
  const mine = row.author === "customer";
  return (
    <div className={"flex items-end gap-2.5 " + (mine ? "flex-row-reverse" : "")}>
      <Sender author={row.author} />
      <div className={"flex max-w-[82%] flex-col gap-1 " + (mine ? "items-end" : "items-start")}>
        <span className="px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          {NAMES[row.author] ?? row.author}
        </span>
        <div
          className={
            "whitespace-pre-wrap break-words px-4 py-2.5 text-[15px] leading-6 shadow-xs " +
            (mine
              ? "rounded-2xl rounded-br-md bg-linear-to-br from-navy to-[#1760ac] text-white"
              : row.author === "staff"
                ? "rounded-2xl rounded-bl-md border border-teal-200 bg-teal-50 text-navy"
                : "rounded-2xl rounded-bl-md border border-slate-200 bg-white text-navy")
          }
        >
          {row.content}
        </div>
      </div>
    </div>
  );
}

function Typing() {
  return (
    <div className="flex items-end gap-2.5" aria-label="Octo is typing">
      <OctoAvatar className="size-8" />
      <div className="flex items-center gap-1 rounded-2xl rounded-bl-md border border-slate-200 bg-white px-4 py-3.5 shadow-xs">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="size-2 animate-bounce rounded-full bg-slate-400"
            style={{ animationDelay: `${i * 0.15}s` }}
          />
        ))}
      </div>
    </div>
  );
}

export default function Chat({
  initialId,
  initialRows,
  handedOff,
}: {
  initialId: string | null;
  initialRows: Row[];
  handedOff: boolean;
}) {
  const [id, setId] = useState(initialId);
  const [rows, setRows] = useState(initialRows);
  const [human, setHuman] = useState(handedOff);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [rows, busy]);
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";
  }, [text]);
  async function submit() {
    if (busy || !text.trim()) return;
    setBusy(true);
    setError("");
    try {
      const result = await send(id, text);
      if ("error" in result) return setError(result.error);
      setId(result.id);
      setRows((old) =>
        Array.from(
          new Map(
            [...old, ...result.rows].map((row) => [row.id, row]),
          ).values(),
        ),
      );
      setHuman(result.handedOff);
      setText("");
      input.current?.focus();
    } catch {
      setError("Connection interrupted. Refresh to check delivery.");
    } finally {
      setBusy(false);
    }
  }
  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    }
  }
  const empty = !rows.length;
  return (
    <section aria-label="Octo chat" className="pt-4">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/70">
        <div
          ref={log}
          role="log"
          aria-live="polite"
          className="flex h-[26rem] flex-col gap-4 overflow-y-auto scroll-smooth p-4 sm:h-[28rem] sm:p-5"
        >
          {empty && !busy ? (
            <div className="m-auto flex max-w-sm flex-col items-center gap-3 text-center">
              <OctoAvatar className="size-16" />
              <h2 className="text-lg font-bold text-navy">How can I help today?</h2>
              <p className="text-sm leading-6 text-slate-600">
                Ask about sourcing, a quotation, dropshipping or where your order is. I can also pass you to your account team.
              </p>
            </div>
          ) : (
            rows.map((row) => <Bubble key={row.id} row={row} />)
          )}
          {busy && <Typing />}
        </div>

        {human && (
          <p role="status" className="flex items-center gap-2 border-t border-teal-200 bg-teal-50 px-4 py-2.5 text-sm text-teal-900">
            <span aria-hidden="true" className="size-2 rounded-full bg-teal-500" />
            Your account team is handling this chat. Refresh for new replies.
          </p>
        )}
        {error && (
          <p role="alert" className="border-t border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
            {error}
          </p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="border-t border-slate-200 bg-white p-3 sm:p-4"
        >
          {empty && !text && !busy && !human && (
            <div className="mb-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
              {STARTERS.map(([label, draft]) => (
                <button
                  key={label}
                  type="button"
                  className="shrink-0 rounded-full border border-blue-200 bg-blue-50/60 px-3.5 py-2 text-sm font-medium text-navy hover:border-navy hover:bg-blue-50"
                  onClick={() => {
                    setText(draft);
                    input.current?.focus();
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-end gap-2 rounded-2xl border border-slate-300 bg-white p-1.5 pl-4 shadow-xs focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
            <textarea
              ref={input}
              aria-label="Message Octo"
              placeholder="Message Octo…"
              maxLength={4000}
              rows={1}
              className="max-h-40 min-h-10 w-full resize-none bg-transparent py-2 text-base leading-6 outline-none placeholder:text-slate-400"
              disabled={busy}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKey}
            />
            <button
              aria-label="Send"
              title="Send (Enter)"
              disabled={busy || !text.trim()}
              className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-white shadow-sm transition hover:bg-primary-hover disabled:opacity-40"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 19V5" /><path d="m5 12 7-7 7 7" />
              </svg>
            </button>
          </div>
          <p className="mt-2 flex flex-wrap justify-between gap-x-4 px-1 text-xs text-slate-500">
            <span>Enter to send · Shift+Enter for a new line</span>
            <span>Keep passwords, bank details and verification codes out of chat.</span>
          </p>
        </form>
      </div>
    </section>
  );
}
