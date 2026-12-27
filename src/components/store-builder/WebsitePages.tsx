"use client";
import { useState } from "react";
import { suggestPages } from "@/app/dropship/store-builder/content-actions";
import {
  editablePages,
  starterPages,
  pageNames,
  movePage,
  type Slug,
  type StorePage,
} from "@/lib/store-pages";
import css from "./Studio.module.css";

type Props = {
  pages?: StorePage[];
  change: (pages: StorePage[]) => void;
  show: (page?: Slug) => void;
  lock: (busy: boolean) => void;
};
export function WebsitePages({ pages, change, show, lock }: Props) {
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
    setMessage("Preparing four page suggestions…");
    lock(true);
    try {
      const r = await suggestPages(tone);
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
      lock(false);
    }
  };
  const apply = (suggestion?: StorePage) => {
    const picks = suggestion ? [suggestion] : suggestions;
    change(
      list.map((p) => {
        const match = picks.find((s) => s.slug === p.slug);
        return match ? { ...p, body: match.body, enabled: true } : p;
      }),
    );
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
      {!suggestions.length && (
        <>
          <label>
            Writing style
            <select value={tone} onChange={(e) => setTone(e.target.value)}>
              {["Simple", "Editorial", "Playful", "Practical"].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <button className={css.primary} type="button" onClick={generate}>
            Suggest four pages
          </button>
          <p className={css.help}>
            AI uses categories from eligible My Products items in your saved
            draft. Your email and prices are excluded.
          </p>
          <button
            type="button"
            onClick={() => {
              setOrigin("Starter text");
              setSuggestions(starterPages());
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
            <details key={p.slug}>
              <summary>{pageNames[p.slug]}</summary>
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
          <button type="button" className={css.primary} onClick={() => apply()}>
            Use {suggestions.length} in preview
          </button>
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
