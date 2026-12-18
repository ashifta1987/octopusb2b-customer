"use client";

import { useState, useRef, useEffect } from "react";
import { send } from "./send";

type Row = { id: string; author: string; content: string };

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
    } catch {
      setError("Connection interrupted. Refresh to check delivery.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      aria-label="Octo chat"
      className="pt-3 space-y-3"
    >
      <div
        ref={log}
        role="log"
        className="max-h-80 overflow-y-auto space-y-3 text-sm"
      >
        {!rows.length && (
          <span className="sr-only">How can I help?</span>
        )}
        {rows.map((row) => (
          <div
            key={row.id}
            className={
              "w-fit max-w-[90%] whitespace-pre-wrap break-words rounded-xl p-3 " +
              (row.author === "customer"
                ? "ml-auto bg-navy text-white"
                : "bg-blue-50 text-navy")
            }
          >
            <strong className="block text-xs">
              {
                {
                  customer: "You",
                  staff: "Account team",
                  bot: "Octo",
                  system: "Update",
                }[row.author]
              }
            </strong>
            {row.content}
          </div>
        ))}
      </div>
      {human && (
        <p role="status" className="text-sm text-teal-800">
          Your account team is handling this chat. Refresh for new replies.
        </p>
      )}
      {error && (
        <p role="alert" className="text-red-800">
          {error}
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="space-y-2"
      >
        <textarea
          ref={input}
          aria-label="Message Octo"
          placeholder="Ask about sourcing, a quote or your latest order…"
          maxLength={4000}
          rows={2}
          className="w-full resize-y rounded-xl border border-slate-300 bg-slate-50 p-3 text-base focus:bg-white"
          disabled={busy}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex flex-wrap items-center justify-end gap-2">
          {!rows.length && !text && !busy && !human && (
            <div className="mr-auto flex flex-wrap gap-2">
              {[
                ["Track a shipment", "Can you help me track shipment "],
                ["Request a quote", "I need a quote for "],
                ["Find a product", "Help me source "],
                ["Dropshipping", "How do I start dropshipping "],
              ].map(([label, draft]) => (
                <button key={label} type="button" className="rounded-full border border-blue-200 px-3 min-h-11 text-sm font-medium text-navy hover:bg-blue-50"
                  onClick={() => { setText(draft); input.current?.focus(); }}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <button
            disabled={busy || !text.trim()}
            className="rounded-lg bg-primary px-7 font-semibold text-white disabled:opacity-60 min-h-11"
          >
            {busy ? "Sending…" : "Ask Octo →"}
          </button>
        </div>
      </form>
      <p className="text-xs text-slate-500">Keep passwords, bank details and verification codes out of chat.</p>
    </section>
  );
}
