"use client";
import { useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { OptimizationContext } from "./OptimizationContext";
import {
  previewOptimization,
  approveOptimization,
  generateOptimization,
  rollbackOptimization,
} from "@/app/dropship/store-builder/optimization-actions";
import {
  previous,
  propose,
  limits,
  initialText,
  type Snapshot,
  type Tactic,
  type Target,
} from "@/lib/optimization-edit";
import { channels, seasons, type Season } from "@/lib/promotion-calendar";
import { money } from "@/lib/hosted-store";
import type { PageUsage } from "@/lib/store-pages";
import css from "./OptimizationReview.module.css";

type Props = {
  title: string;
  tactic: Tactic;
  usage?: PageUsage | null;
  check: () => void;
  disabled: boolean;
};
const fields = {
  order: "Homepage section order",
  intro: "Homepage introduction",
  use: "Product description",
  scan: "Product description",
  search: "Search description",
  social: "Social caption",
};
function Example({
  s,
  value,
  slot,
  after,
}: {
  s: Snapshot;
  value: string;
  slot: number;
  after: boolean;
}) {
  const {
    target: { tactic: k },
    draft: d,
    item: p,
  } = s;
  const post = s.posts[slot];
  return (
    <section className={css.example} data-after={after}>
      <h4>{after ? "After" : "Before"}</h4>
      {k === "order" ? (
        <ol>
          {value.split(" → ").map((section) => (
            <li key={section} data-product={section === "products"}>
              {section}
            </li>
          ))}
        </ol>
      ) : (
        <>
          {k === "intro" ? (
            <strong>{d.design?.collection || d.name}</strong>
          ) : k === "search" ? (
            <strong className={css.blue}>
              {d.studio?.productSeo?.[p.id]?.title || p.title + " · " + d.name}
            </strong>
          ) : (
            <>
              <div className={css.item}>
                <img alt={p.title} width="86" height="86" src={p.image} />
                <div>
                  <strong>{k === "social" ? post.heading : p.title}</strong>
                  <span>
                    {k === "social"
                      ? channels[post.channel].name + " · " + post.date
                      : money(p.priceCents)}
                  </span>
                </div>
              </div>
            </>
          )}
          <p>
            {value || <em>{after ? "Enter proposed text" : "No text set"}</em>}
          </p>
        </>
      )}
    </section>
  );
}
export function OptimizationReview(props: Props) {
  const ctx = useContext(OptimizationContext);
  const [open, setOpen] = useState(false);
  if (!ctx) return null;
  return (
    <>
      <button
        type="button"
        className={css.launch}
        disabled={props.disabled || !ctx.ready}
        onClick={() => setOpen(true)}
      >
        Preview change
      </button>
      {open &&
        createPortal(
          <Review {...props} close={() => setOpen(false)} />,
          document.body,
        )}
    </>
  );
}
function Review({
  title,
  tactic,
  usage,
  check,
  close,
}: Props & { close: () => void }) {
  const ctx = useContext(OptimizationContext)!;
  const dialog = useRef<HTMLDialogElement>(null);
  const [target, setTarget] = useState<Target>(() => ({
    scope: ctx.scope,
    revision: ctx.revision,
    title,
    tactic,
    season:
      new Date().getUTCMonth() === 11 || new Date().getUTCMonth() === 0
        ? "New Year"
        : "Everyday",
  }));
  const [s, setSnapshot] = useState<Snapshot>();
  const [slot, setSlot] = useState(0);
  const [text, setText] = useState("");
  const [source, setSource] = useState("Starter suggestion");
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState<
    "loading" | "save" | "generate" | "undo" | ""
  >("loading");
  const [saved, setSaved] = useState<{ revision: number; version: number }>();
  const [restored, setRestored] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const social = tactic === "social";
  const locked = !!busy || !!saved || blocked;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  function reset(data: Snapshot, i: number) {
    setSlot(i);
    setText(initialText(data, i));
    setSource("Starter suggestion");
    setConfirmed(false);
    setError("");
  }
  useEffect(() => {
    let active = true;
    setBusy("loading");
    setError("");
    setSnapshot(undefined);
    previewOptimization(target)
      .then((r) => {
        if (!active) return;
        if ("error" in r) {
          setError(r.error);
          return;
        }
        const data = r.snapshot;
        setSnapshot(data);
        reset(
          data,
          social ? data.posts.findIndex((p) => p.channel !== "homepage") : 0,
        );
      })
      .catch(() => {
        if (active) setError("Could not check the saved draft. Try again.");
      })
      .finally(() => {
        if (active) setBusy("");
      });
    return () => {
      active = false;
    };
  }, [target, social]);
  const before = s ? previous(s, slot) : "";
  const next = s ? propose(s, { slot, text }) : undefined;
  const approve = async (undo: boolean) => {
    if (
      !confirmed ||
      !s ||
      !next ||
      busy ||
      blocked ||
      restored ||
      undo !== !!saved
    )
      return;
    if (
      !ctx.ready ||
      ctx.scope !== target.scope ||
      ctx.revision !== (saved?.revision ?? target.revision)
    ) {
      setError("The draft changed. Reopen this preview.");
      return;
    }
    setBusy(undo ? "undo" : "save");
    setError("");
    setConfirmed(false);
    try {
      const result =
        undo && !social
          ? await rollbackOptimization(target, true)
          : await approveOptimization({
              target,
              item: s.item,
              approved: true,
              version: saved?.version ?? s.version,
              before: undo ? next.after : before,
              edit: { slot, text: undo ? before : text },
            });
      if ("error" in result) {
        setBlocked(true);
        setError(result.error);
        return;
      }
      if (!social && !ctx.accept(result.revision - 1, result.draft)) {
        setBlocked(true);
        setError(
          "Saved to your account. Reload Store Builder before editing again.",
        );
        return;
      }
      if (undo) setRestored(true);
      else setSaved({ revision: result.revision, version: result.version });
    } catch {
      setBlocked(true);
      setError("Save status unknown. Reload before trying again.");
    } finally {
      setBusy("");
    }
  };
  const generate = async () => {
    if (locked || !s || !usage?.remaining || usage.retryAt) return;
    setBusy("generate");
    setConfirmed(false);
    setError("");
    try {
      const r = await generateOptimization(target, slot, s.version);
      if ("error" in r) setError(r.error);
      else if (!propose(s, { slot, text: r.text }))
        setError(
          "No different, valid suggestion returned. You can edit the text yourself.",
        );
      else {
        setText(r.text);
        setSource("AI suggestion");
      }
    } catch {
      setError("The AI suggestion is unavailable. Your draft is unchanged.");
    } finally {
      setBusy("");
      check();
    }
  };
  const writing = busy === "save" || busy === "undo";
  return (
    <dialog
      className={css.modal}
      ref={dialog}
      aria-label="Review optimization"
      onCancel={(e) => {
        e.preventDefault();
        if (!writing) close();
      }}
    >
      <header>
        <div>
          <small>
            {social ? "CAMPAIGN PLANNER" : "PRIVATE DRAFT"}
            {(!social || s) &&
              " · V" +
                ((social
                  ? (saved?.version ?? s?.version ?? 0)
                  : (saved?.revision ?? target.revision)) +
                  (restored ? 1 : 0))}
          </small>
          <h3>{fields[tactic]}</h3>
        </div>
        <button type="button" disabled={writing} onClick={close}>
          {saved ? "Done" : "Cancel"}
        </button>
      </header>
      <div className={css.body}>
        {social && (
          <div className={css.pickers}>
            <label>
              Campaign season
              <select
                disabled={locked}
                value={target.season}
                onChange={(e) => {
                  setSnapshot(undefined);
                  setTarget({ ...target, season: e.target.value as Season });
                }}
              >
                {seasons.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {s && (
              <label>
                Saved post
                <select
                  value={slot}
                  disabled={locked}
                  onChange={(e) => reset(s, Number(e.target.value))}
                >
                  {s.posts.map((post, i) =>
                    post.channel !== "homepage" ? (
                      <option value={i} key={i}>
                        {channels[post.channel].name} · {post.date}
                      </option>
                    ) : null,
                  )}
                </select>
              </label>
            )}
          </div>
        )}
        {busy === "loading" && (
          <p role="status">Checking My Products and the saved version…</p>
        )}
        {s && (
          <>
            <p>
              {social
                ? "Only this caption will change. Dates and other posts stay the same."
                : tactic === "search"
                  ? "Only the search description will change. Search visibility stays as configured."
                  : tactic === "order"
                    ? "Moves Products up one position. Empty sections stay hidden."
                    : "Only the text shown here will change. Prices, photos and product selection stay the same."}
            </p>
            <div className={css.compare}>
              <Example s={s} value={before} slot={slot} after={false} />
              <Example
                s={s}
                value={
                  tactic === "order" ? (next?.after ?? before) : text.trim()
                }
                slot={slot}
                after
              />
            </div>
            {!saved && tactic !== "order" && (
              <>
                <label className={css.editor}>
                  Proposed text · {source}
                  <textarea
                    rows={4}
                    maxLength={limits[tactic]}
                    disabled={locked}
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      setConfirmed(false);
                      setSource("Your edit");
                      setError("");
                    }}
                  />
                </label>
                <div className={css.tools}>
                  <button
                    type="button"
                    onClick={generate}
                    disabled={locked || !usage?.remaining || !!usage.retryAt}
                  >
                    {busy === "generate" ? "Preparing…" : "Suggest with AI"}
                  </button>
                  <span>
                    {text.length} / {limits[tactic]}{" "}
                    {usage?.retryAt
                      ? " · AI available " +
                        new Date(usage.retryAt).toLocaleString()
                      : ""}
                  </span>
                </div>
              </>
            )}
            {!next && (
              <p role="status">
                {tactic === "order"
                  ? "Products is already first."
                  : before.trim() === text.trim()
                    ? "Edit the text to make a change."
                    : "Use plain text without links, prices, payment instructions or unsupported offers."}
              </p>
            )}
            {saved && (
              <p className={css.success} role="status">
                {restored
                  ? "Previous version restored."
                  : social
                    ? "Caption saved to the private calendar. Undo is available until you close this review."
                    : "Draft saved. The previous version is also available in Design history."}
              </p>
            )}
            {!restored && !blocked && next && (
              <>
                <label className={css.consent}>
                  <input
                    type="checkbox"
                    checked={confirmed}
                    disabled={!!busy}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  {saved
                    ? "I want to restore the Before version."
                    : social
                      ? "I approve this caption for the private calendar."
                      : "I approve this change to my saved draft."}
                </label>
                <button
                  type="button"
                  disabled={!confirmed || !!busy}
                  className={css.primary}
                  onClick={() => approve(!!saved)}
                >
                  {writing
                    ? "Saving…"
                    : saved
                      ? "Undo saved change"
                      : social
                        ? "Save caption"
                        : "Save to draft"}
                </button>
              </>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <p className={css.note}>
          No publishing, social posting or checkout changes.
        </p>
      </div>
    </dialog>
  );
}
