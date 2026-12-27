"use client";
import { useState, useEffect } from "react";
import {
  pageAllowance,
  suggestPages,
} from "@/app/dropship/store-builder/content-actions";
import {
  editablePages,
  usePageText,
  slugs,
  type PageUsage,
  starterPages,
  pageNames,
  movePage,
  type Slug,
  type StorePage,
} from "@/lib/store-pages";
import css from "./Studio.module.css";

type Props = {
  pages?: StorePage[];
  visible: boolean;
  change: (pages: StorePage[]) => void;
  show: (page?: Slug) => void;
  lock: (busy: boolean) => void;
};
function localReset(ms: number) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(Math.ceil(ms / 60000) * 60000);
}
export function WebsitePages({ pages, change, show, lock, visible }: Props) {
  const [target, setTarget] = useState<Slug | "all">("all");
  const [usage, setUsage] = useState<PageUsage | null | undefined>();
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!visible) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setUsage(undefined);
    pageAllowance()
      .catch(() => null)
      .then((data) => {
        if (disposed) return;
        setUsage(data);
        const until = data?.retryAt ?? data?.resetsAt;
        if (until)
          timer = setTimeout(
            () => setRefresh((n) => n + 1),
            Math.min(86401000, Math.max(30000, until - Date.now() + 1500)),
          );
      });
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [refresh, visible]);
  const requestPage = target === "all" ? undefined : target;
  const list = editablePages(pages);
  const [tone, setTone] = useState("Simple"),
    [suggestions, setSuggestions] = useState<StorePage[]>([]),
    [message, setMessage] = useState("");
  const [origin, setOrigin] = useState<"AI suggestions" | "Starter text">(
    "AI suggestions",
  );
  const [selected, select] = useState<Slug>("about");
  const active = list.find((p) => p.slug === selected)!;
  function update(patch: Partial<StorePage>) {
    const next = { ...active, ...patch };
    change(list.map((p) => (p.slug === selected ? next : p)));
    show(next.enabled ? selected : undefined);
  }
  const generate = async () => {
    if (usage === undefined || usage?.retryAt) return;
    setMessage(
      requestPage
        ? "Preparing " + pageNames[requestPage] + "…"
        : "Preparing four page suggestions…",
    );
    lock(true);
    try {
      const r = await suggestPages(tone, requestPage);
      if ("error" in r) {
        setMessage(r.error);
        return;
      }
      setOrigin("AI suggestions");
      setSuggestions(r.pages);
      setMessage(
        "Read each suggestion. Check delivery terms before using the text.",
      );
    } catch {
      setMessage("AI is unavailable. You can write each page below.");
    } finally {
      setRefresh((n) => n + 1);
      lock(false);
    }
  };
  const apply = (suggestion?: StorePage) => {
    const picks = suggestion ? [suggestion] : suggestions;
    change(usePageText(list, picks));
    const first = picks[0].slug;
    select(first);
    show(first);
    const left = suggestions.filter((p) => !picks.includes(p));
    setSuggestions(left);
    setMessage(
      left.length
        ? "Review the remaining suggestions."
        : "Applied to preview. Save your draft to keep the pages.",
    );
  };
  return (
    <div className={css.section}>
      <h3>Website pages</h3>
      <p className={css.help}>
        Use AI, start with a template or write your own pages. Only enabled
        pages appear in the menu after publication.
      </p>
      <div className={css.quota}>
        <div>
          <strong>AI requests</strong>
          <button
            type="button"
            onClick={() => setRefresh((n) => n + 1)}
            disabled={usage === undefined}
            aria-label="Refresh AI allowance"
          >
            Refresh
          </button>
        </div>
        <div role="status">
          {usage === undefined ? (
            "Checking availability…"
          ) : usage === null ? (
            "Couldn’t check the allowance. You can still request a suggestion."
          ) : (
            <>
              <span>
                {usage.remaining} of {usage.limit} left
              </span>
              <meter
                aria-label="AI requests remaining"
                min={0}
                max={usage.limit}
                value={usage.remaining}
              />
              {usage.sharedBusy && <span>Shared service limit reached.</span>}
              {usage.retryAt ? (
                <span>Available again {localReset(usage.retryAt)}</span>
              ) : usage.resetsAt ? (
                <span>Resets {localReset(usage.resetsAt)}</span>
              ) : null}
            </>
          )}
        </div>
        <p className={css.help}>
          Shared with AI design and product descriptions. One request covers one
          page or all four. Templates are free to use.
        </p>
      </div>
      {!suggestions.length && (
        <>
          <label>
            Pages to draft
            <select
              value={target}
              onChange={(e) => {
                setTarget(e.target.value as Slug | "all");
                setMessage("");
              }}
            >
              <option value="all">All four pages</option>
              {slugs.map((slug) => (
                <option key={slug} value={slug}>
                  {pageNames[slug]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Writing style
            <select value={tone} onChange={(e) => setTone(e.target.value)}>
              {["Simple", "Editorial", "Playful", "Practical"].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <button
            className={css.primary}
            type="button"
            disabled={usage === undefined || !!usage?.retryAt}
            onClick={generate}
          >
            {requestPage
              ? "Suggest " + pageNames[requestPage]
              : "Suggest four pages"}
          </button>
          <p className={css.help}>
            AI uses categories from eligible My Products items in your saved
            draft. Your email and prices are excluded.
          </p>
          <button
            type="button"
            onClick={() => {
              setOrigin("Starter text");
              setSuggestions(
                starterPages().filter(
                  (p) => !requestPage || p.slug === requestPage,
                ),
              );
              setMessage(
                "These are editable templates. Check the wording before using it.",
              );
            }}
          >
            Review starter text without AI
          </button>
        </>
      )}
      {message && (
        <p role="status" className={css.help}>
          {message}
        </p>
      )}
      {suggestions.length > 0 && (
        <div className={css.groupEdit}>
          <strong>{origin}</strong>
          {suggestions.map((p) => (
            <details
              key={p.slug}
              open={suggestions.length === 1 ? true : undefined}
            >
              <summary>{pageNames[p.slug]}</summary>
              {list.find((x) => x.slug === p.slug)?.body && (
                <>
                  <strong>Current text</strong>
                  <p className={css.proposal}>
                    {list.find((x) => x.slug === p.slug)?.body}
                  </p>
                </>
              )}
              <strong>Suggested text</strong>
              <p className={css.proposal}>{p.body}</p>
              <button type="button" onClick={() => apply(p)}>
                Use {pageNames[p.slug]} text
              </button>
            </details>
          ))}
          <p className={css.help}>
            Using suggestions replaces the corresponding text and enables those
            pages in the preview.
          </p>
          {suggestions.length > 1 && (
            <button
              type="button"
              className={css.primary}
              onClick={() => apply()}
            >
              Use {suggestions.length} in preview
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSuggestions([]);
              setMessage("");
            }}
          >
            Discard suggestions
          </button>
        </div>
      )}
      <h3>Navigation menu</h3>
      <p className={css.help}>
        Select a page to edit it. Use the arrows to change the menu order.
      </p>
      {list.map((p, i) => (
        <div className={css.pageRow} key={p.slug}>
          <button
            type="button"
            aria-pressed={selected === p.slug}
            onClick={() => {
              select(p.slug);
              show(p.enabled ? p.slug : undefined);
            }}
          >
            {p.label || pageNames[p.slug]}{" "}
            <small>{p.enabled ? "On" : "Hidden"}</small>
          </button>
          {[-1, 1].map((n) => (
            <button
              key={n}
              type="button"
              disabled={!list[i + n]}
              aria-label={
                "Move " + pageNames[p.slug] + (n === 1 ? " down" : " up")
              }
              onClick={() => change(movePage(list, i, n))}
            >
              {n === 1 ? "↓" : "↑"}
            </button>
          ))}
        </div>
      ))}
      <div className={css.groupEdit}>
        <h3>{pageNames[selected]}</h3>
        <label>
          Menu label
          <input
            value={active.label}
            maxLength={32}
            onChange={(e) => update({ label: e.target.value })}
          />
        </label>
        {selected === "faq" && (
          <p className={css.help}>
            Write one question and answer per line. End each question with a
            question mark.
          </p>
        )}
        {selected === "shipping" && (
          <p className={css.help}>
            The selling country is shown automatically. Enter only delivery
            terms you can honour.
          </p>
        )}
        {selected === "contact" && (
          <p className={css.help}>
            Your public support email is added automatically. No customer
            information is collected here.
          </p>
        )}
        <label>
          Page text
          <textarea
            rows={7}
            maxLength={2200}
            value={active.body}
            onChange={(e) =>
              update({ body: e.target.value.replace(/\r/g, "") })
            }
          />
        </label>
        <label className={css.check}>
          <input
            type="checkbox"
            checked={active.enabled}
            onChange={(e) => update({ enabled: e.target.checked })}
          />
          Show this page in the menu
        </label>
        {active.enabled && (
          <button type="button" onClick={() => show(selected)}>
            Preview this page
          </button>
        )}
      </div>
    </div>
  );
}
