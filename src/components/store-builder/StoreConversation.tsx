"use client";
import { useEffect, useRef, useState } from "react";
import { checkStoreConversation } from "@/app/dropship/store-builder/review-actions";
import {
  interpretMessage,
  pageAllowance,
} from "@/app/dropship/store-builder/content-actions";
import {
  checkMessage,
  chosenItems,
  contextFor,
  guide,
  previewOf,
  revise,
  lookFor,
} from "@/lib/store-conversation";
import {
  differences,
  rebuild,
  type AccountReview,
  type Refinement,
} from "@/lib/store-mcp-review";
import { draftKey } from "@/lib/store-agent";
import { money } from "@/lib/hosted-store";
import { themes } from "@/lib/store-design";
import type { PageUsage, Slug } from "@/lib/store-pages";
import type { Draft, StoreProduct, ShippingMap } from "@/lib/store-builder";
import { StoreCanvas } from "./StoreCanvas";
import css from "./StoreConversation.module.css";

type Props = {
  draft: Draft;
  countryLabel: string;
  products: StoreProduct[];
  shipping: ShippingMap;
  phase: string;
  canEdit: boolean;
  accountReview?: AccountReview;
  onApply: (next: Draft, turns: Refinement[]) => Promise<boolean>;
};
type Turn = ReturnType<typeof revise> & {
  message: string;
  mode: string;
  summary: string;
  stamp: string;
  step?: Refinement;
};
const examples = [
  "Create a premium store with a 40% markup, an editorial banner and starter pages.",
  "Make it warmer",
  "Use a ribbon banner",
  "Restore saved prices",
];
export function StoreConversation({
  draft,
  countryLabel,
  products,
  shipping,
  phase,
  canEdit,
  onApply,
  accountReview,
}: Props) {
  const [message, setMessage] = useState("");

  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [usage, setUsage] = useState<PageUsage | null>();
  const [refresh, setRefresh] = useState(0);
  const [mode, setMode] = useState<"AI" | "Guided">("AI");
  const [detail, setDetail] = useState(0);
  const [page, setPage] = useState<Slug>();
  const [open, setOpen] = useState(false);
  const [approved, setApproved] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const edit = useRef<HTMLTextAreaElement>(null);
  const stamp = JSON.stringify([
    draftKey(draft),
    products,
    products.map((p) => shipping.get(p.id)),
    phase,
    canEdit,
  ]);
  const live = useRef(stamp);
  live.current = stamp;
  const [history, setHistory] = useState<Turn[]>(() => {
    if (!accountReview) return [];
    const seed = rebuild(accountReview);
    return [
      {
        ...seed,
        stamp,
        mode: "ChatGPT",
        message: "Review my ChatGPT store proposal",
        summary: [
          seed.draft.name,
          lookFor(seed.draft).preset,
          seed.draft.studio?.promo?.style || "No banner",
          money(seed.lines[0].price) + " USD",
        ].join(" · "),
      },
    ];
  });
  const last = history.at(-1);
  const stale = !!last && last.stamp !== stamp;
  const current = last?.draft ?? draft;
  const changes = accountReview ? differences(draft, current) : [];
  const show = last && !stale ? previewOf(current, products) : undefined;
  const ready = canEdit && phase === "ready" && !busy && (mode==="Guided" || (!!usage && !usage.retryAt));
  const resetView = () => {
    setDetail(0);
    setPage(undefined);
    setApproved(false);
    setOpen(false);
  };
  useEffect(() => {
    let active = true;
    pageAllowance()
      .then((data) => {
        if (active) {
          setUsage(data);
          if (!data || data.retryAt) setMode("Guided");
        }
      })
      .catch(() => {
        if (active) {setUsage(null);setMode("Guided");}
      });
    return () => {
      active = false;
    };
  }, [refresh]);
  useEffect(() => {
    if (last) end.current?.scrollTo(0, end.current.scrollHeight);
  }, [last]);
  const verify = async () => {
    const selected = chosenItems(draft, products);
    const validated = await checkStoreConversation(
      draft,
      selected.map((x) => x.id),
    );
    if (
      !validated ||
      validated.length !== selected.length ||
      validated.some(
        (p, i) =>
          !p ||
          Object.entries(selected[i]).some(
            ([key, value]) => p[key as keyof typeof p] !== value,
          ),
      ) ||
      live.current !== stamp
    )
      throw Error(
        "Your selection, stock, cost or saved draft changed. Refresh Store Builder before trying again.",
      );
  };
  const send = async () => {
    if (!ready || stale || !message.trim()) return;
    const text = message.replace(/\s+/g, " ").trim();
    setError("");
    setBusy("Checking My Products…");
    try {
      if (accountReview && history.length >= 12)
        throw Error(
          "Undo the last request or start a new review after 11 refinements.",
        );
      checkMessage(text);
      await verify();
      let plan: unknown;
      if (mode === "AI") {
        setBusy("Preparing a design…");
        const result = await interpretMessage(text, contextFor(current));
        setRefresh((x) => x + 1);
        if ("error" in result) throw Error(result.error);
        plan = result.plan;
        await verify();
      } else plan = guide(text, current);
      const result = revise({
        base: draft,
        current,
        products,
        shipping,
        message: text,
        plan,
        guided: mode === "Guided",
      });
      const d = result.draft;
      if (!previewOf(d, products))
        throw Error(
          "Check your store name, contact details, market and approved images.",
        );
      const summary = [
        d.name,
        themes.find((t) => t.id === d.design?.preset)?.name,
        d.studio?.promo?.style
          ? d.studio.promo.style + " banner"
          : "No promotion",
        (d.studio?.pages?.filter((p) => p.enabled).length || 0) + " pages",
        result.rule?.kind === "original"
          ? "Saved prices"
          : result.rule
            ? result.rule.bp / 100 + "% " + result.rule.kind
            : "Prices retained or filled if missing",
      ].join(" · ");
      setHistory([
        ...history.slice(-11),
        {
          ...result,
          message: text,
          mode,
          summary,
          stamp,
          step: { message: text, plan, guided: mode === "Guided" },
        },
      ]);
      resetView();
      setMessage("");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to prepare a suggestion.",
      );
    } finally {
      setBusy("");
    }
  };
  const apply = async () => {
    if (
      !ready ||
      !last ||
      !approved ||
      stale ||
      !show ||
      message.trim() ||
      (accountReview && !changes.length)
    )
      return;
    setBusy("Rechecking before saving…");
    setError("");
    try {
      await verify();
      if (live.current !== last.stamp)
        throw Error("The proposal changed. Start again.");
      if (
        !(await onApply(
          last.draft,
          history.flatMap((t) => (t.step ? [t.step] : [])),
        ))
      )
        throw Error(
          "Could not confirm the draft save. Check your save status.",
        );
      setHistory([]);
      resetView();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save unavailable.");
    } finally {
      setBusy("");
    }
  };
  const changeMode = (next: "Guided" | "AI") => {
    setMode(next);
    setError("");
  };
  return (
    <section className={css.chat} aria-label="Store conversation">
      <header>
        <div>
          <h3>
            {accountReview
              ? "Refine your ChatGPT proposal"
              : "Build in conversation"}
          </h3>
          <p>{countryLabel} · USD · Checkout off</p>
        </div>
        <strong>Private</strong>
      </header>
      {accountReview ? (
        <p>
          Only the selected dish soap dispenser is included. Your saved content
          is carried over. Starter pages fill gaps and leave existing pages
          intact.
        </p>
      ) : (
        <p>
          Uses your store selection, or the first 20 eligible My Products items at most if
          your store is empty. Review each proposal before saving.
        </p>
      )}
      <div className={css.modes} role="group" aria-label="Assistant mode">
        <button
          type="button"
          disabled={!!busy}
          aria-pressed={mode === "Guided"}
          onClick={() => changeMode("Guided")}
        >
          Guided
        </button>
        <button
          type="button"
          disabled={!!busy || !!usage?.retryAt || !usage}
          aria-pressed={mode === "AI"}
          onClick={() => changeMode("AI")}
        >
          AI
        </button>
        <span>
          {usage?.retryAt
            ? "AI available " + new Date(usage.retryAt).toLocaleString()
            : usage
              ? usage.remaining + " AI requests left"
              : usage === null
                ? "AI allowance unknown"
                : "Checking allowance…"}
        </span>
        <button
          type="button"
          aria-label="Refresh conversation allowance"
          disabled={!!busy}
          onClick={() => setRefresh((x) => x + 1)}
        >
          ↻
        </button>
      </div>
      {mode === "AI" ? (
        <p>
          AI receives your message, current visual settings, market and a
          selected category. Leave private details out.
        </p>
      ) : (
        <p>
          Guided uses local rules for themes, colours, banners, starter pages
          and pricing. No AI requests.
        </p>
      )}
      {history.length > 0 && (
        <div
          ref={end}
          className={css.thread}
          role="log"
          aria-label="Conversation history"
        >
          {history.map((x, i) => (
            <div key={i}>
              <p>{x.message}</p>
              <div>
                <strong>{x.mode} proposal</strong>
                <br />
                {x.summary}
              </div>
            </div>
          ))}
        </div>
      )}
      {stale && (
        <p role="alert">
          The saved draft or quotes changed. Discard this conversation to start
          again.
        </p>
      )}
      <div className={css.examples}>
        {examples.map((q, i) => (
          <button
            key={q}
            type="button"
            disabled={!!busy || stale}
            onClick={() => {
              setApproved(false);
              setMessage(q);
              edit.current?.focus();
              setError("");
            }}
          >
            {
              [
                "Premium store",
                "Warmer style",
                "Ribbon banner",
                "Saved prices",
              ][i]
            }
          </button>
        ))}
      </div>
      <textarea
        ref={edit}
        aria-label="Message Store Agent"
        value={message}
        disabled={!!busy || stale}
        maxLength={360}
        rows={3}
        placeholder={last ? "Refine this proposal…" : examples[0]}
        onChange={(e) => {
          setMessage(e.target.value);
          setError("");
          setApproved(false);
        }}
      />
      <div className={css.buttons}>
        <button
          className={css.primary}
          type="button"
          disabled={!ready || stale || message.trim().length < 3}
          onClick={send}
        >
          {busy || (!last ? "Prepare proposal" : "Refine proposal")}
        </button>
        {last && (
          <>
            <button
              type="button"
              disabled={
                !!busy || stale || (!!accountReview && history.length === 1)
              }
              onClick={() => {
                setHistory(history.slice(0, -1));
                resetView();
                setError("");
                setMessage("");
              }}
            >
              Undo last request
            </button>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => {
                setHistory(accountReview ? history.slice(0, 1) : []);
                resetView();
                setMessage("");
                setError("");
              }}
            >
              {accountReview ? "Reset refinements" : "Discard conversation"}
            </button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className={css.error}>
          {error}
        </p>
      )}
      {last && show && (
        <div className={css.review}>
          <h4>Review your draft</h4>
          <p>{last.summary}</p>
          {accountReview &&
            (changes.length ? (
              <div
                className={css.diff}
                aria-label="Changes to your saved draft"
              >
                <div>
                  <strong>Setting</strong>
                  <strong>Saved</strong>
                  <strong>Proposed</strong>
                </div>
                {changes.map((x) => (
                  <div key={x.label}>
                    <strong>{x.label}</strong>
                    <span>{x.before}</span>
                    <span>{x.after}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p role="status">
                This matches your saved draft. No changes to approve.
              </p>
            ))}
          <p>
            Markup is added to the delivered cost. Margin is calculated after
            delivery and payment fees. Prices round up to the next cent.
          </p>
          <div className={css.lines}>
            {last.lines.map((x, i) => (
              <div key={i}>
                <span>{x.title}</span>
                <strong>
                  {x.previous && x.price !== x.previous && (
                    <del>{money(x.previous)} → </del>
                  )}
                  {money(x.price)}
                </strong>
                <span>{(x.margin / 100).toFixed(2)}% margin</span>
              </div>
            ))}
          </div>
          <p>
            {current.headline} · {lookFor(current).paper} /{" "}
            {lookFor(current).accent} · {lookFor(current).font} headings
          </p>
          {current.studio?.promo && (
            <p>Featured first in banner · {current.studio.promo.heading}</p>
          )}
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? "Hide store preview" : "Preview proposed store"}
          </button>
          {open && (
            <div className={css.viewport}>
              <StoreCanvas
                store={show}
                detail={detail}
                page={page}
                onView={(x) => {
                  setPage(undefined);
                  setDetail(x);
                }}
                onPage={(x) => {
                  setDetail(0);
                  setPage(x);
                }}
              />
            </div>
          )}
          <label>
            <input
              type="checkbox"
              checked={approved}
              disabled={
                !!busy ||
                !!message.trim() ||
                (!!accountReview && !changes.length)
              }
              onChange={(e) => setApproved(e.target.checked)}
            />
            I approve the proposed design, products and retail prices for my
            private draft.
          </label>
          <button
            className={css.primary}
            type="button"
            disabled={
              !approved ||
              !ready ||
              !!message.trim() ||
              (!!accountReview && !changes.length)
            }
            onClick={apply}
          >
            Save approved draft
          </button>
          <p>
            Saving replaces these draft settings. Your published store stays
            unchanged.
          </p>
        </div>
      )}
      <details>
        <summary>What can I ask?</summary>
        <p>
          Use “40% markup” for cost plus 40%, or “30% margin” for a target
          profit margin. Choose a premium, minimal, dark, coastal or warm style.
          Try “add starter pages” to fill missing pages, or “remove banner”. For
          a store name use “called” followed by a name in double quotes. Choose
          products and destination in Store Builder.
        </p>
      </details>
    </section>
  );
}
