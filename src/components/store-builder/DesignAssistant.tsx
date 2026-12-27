"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { suggestDesign } from "@/app/dropship/store-builder/hosted-actions";
import {
  changes,
  compose,
  describe,
  designBrief,
  exactDesign,
  fields,
  scopes,
  type Look,
  type Field,
  type Scope,
} from "@/lib/design-proposal";
import css from "./Studio.module.css";
import ui from "./DesignAssistant.module.css";

const examples = [
  "Cream background and navy accent",
  "Use serif headings and square corners",
  "Show product summaries and hide categories",
];
type Props = {
  now: Look & { name: string };
  country: string;
  busy: boolean;
  lock: (on: boolean) => void;
  preview: (look: Look | null, before: boolean) => void;
  apply: (value: Look) => void;
};
type Offer = {
  look: Look;
  chosen: Field[];
  source: "AI" | "Local";
  before: boolean;
};
export function DesignAssistant({
  now,
  country,
  busy,
  lock,
  preview,
  apply,
}: Props) {
  const [brief, setBrief] = useState("");
  const [scope, setScope] = useState<Scope>("Visual style");
  const [offer, setOffer] = useState<Offer>();
  const [message, setMessage] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const selected = offer ? compose(now, offer.look, offer.chosen) : now;
  const local = exactDesign(selected, brief);
  // Wait for React to mount the change list before scrolling the editor sidebar.
  const briefBox = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    panel.current?.querySelector("h3")?.focus({ preventScroll: true });
    panel.current?.parentElement?.scrollTo({ top: 0, behavior: "instant" });
  }, [offer?.look]);
  const review = (next?: Offer) => {
    setOffer(next);
    setMessage("");
    preview(
      next ? (next.before ? now : compose(now, next.look, next.chosen)) : null,
      !!next?.before,
    );
  };
  const propose = (look: Look, source: Offer["source"]) => {
    if (!changes(selected, look).length) {
      setMessage(
        "Those settings already match the preview. Try a different request.",
      );
      return;
    }
    const chosen = changes(now, look);
    if (!chosen.length) {
      setMessage(
        "This matches the original. Discard the proposal to return to it.",
      );
      return;
    }
    review({ look, chosen, source, before: false });
    setBrief("");
  };
  const generate = async () => {
    setMessage("");
    lock(true);
    try {
      const prompt = designBrief(selected.design, scope, brief);
      const r = await suggestDesign(now.name, country, prompt);
      if (!r.ok) {
        setMessage(r.message + " Exact edits are still available locally.");
        return;
      }
      propose(compose(selected, r, scopes[scope]), "AI");
    } catch {
      setMessage(
        "Could not prepare a design. Use a short plain-text request or try an exact edit.",
      );
    } finally {
      lock(false);
    }
  };
  if (now.headline.length > 80 || /[<>\x00-\x1f\x7f]/.test(now.headline))
    return (
      <p role="alert">
        Check your headline in Customize before requesting design changes.
      </p>
    );
  return (
    <div ref={panel} className={css.section}>
      {offer && (
        <>
          <div className={ui.summary}>
            <h3 tabIndex={-1}>Review changes</h3>
            <p role="status">
              {offer.source} proposal · {offer.chosen.length} of{" "}
              {changes(now, offer.look).length} selected
            </p>
          </div>
          <div
            className={ui.switcher}
            role="group"
            aria-label="Compare designs"
          >
            <button
              type="button"
              aria-pressed={offer.before}
              onClick={() => review({ ...offer, before: true })}
            >
              Before
            </button>
            <button
              type="button"
              aria-pressed={!offer.before}
              onClick={() => review({ ...offer, before: false })}
            >
              After
            </button>
          </div>
          <div className={ui.list}>
            {changes(now, offer.look).map((k) => (
              <label className={ui.change} key={k}>
                <input
                  type="checkbox"
                  aria-label={fields[k]}
                  checked={offer.chosen.includes(k)}
                  onChange={(e) =>
                    review({
                      ...offer,
                      before: false,
                      chosen: e.target.checked
                        ? [...offer.chosen, k]
                        : offer.chosen.filter((x) => x !== k),
                    })
                  }
                />
                <span>
                  {fields[k]}
                  <span className={ui.values}>
                    {[now, offer.look].map((item, i) => (
                      <span key={i}>
                        {i === 1 && " → "}
                        {(k === "accent" || k === "paper") && (
                          <i style={{ backgroundColor: item.design[k] }} />
                        )}
                        {describe(item, k)}
                      </span>
                    ))}
                  </span>
                </span>
              </label>
            ))}
          </div>
          <p className={css.help}>
            Apply to this editor only. Undo reverses the entire edit. Saving and
            publishing are separate.
          </p>
          <button
            type="button"
            className={css.primary}
            disabled={offer.before || !offer.chosen.length}
            onClick={() => apply(selected)}
          >
            Apply selected changes
          </button>
          <button
            type="button"
            onClick={() => {
              review();
              setBrief("");
            }}
          >
            Discard proposal
          </button>
        </>
      )}
      <h3 tabIndex={-1}>
        {offer ? "Refine selected changes" : "Describe your design"}
      </h3>
      <label>
        Design brief
        <textarea
          ref={briefBox}
          rows={3}
          maxLength={220}
          disabled={offer?.before}
          value={brief}
          onChange={(e) => {
            setBrief(e.target.value);
            setMessage("");
          }}
          placeholder="Give this shop a warm, editorial look with earthy colours."
        />
      </label>
      {offer?.before ? (
        <p className={css.help}>
          Switch to After to refine or apply the proposal.
        </p>
      ) : (
        <>
          {local ? (
            <button
              type="button"
              className={css.primary}
              onClick={() => propose(local, "Local")}
            >
              Preview exact edits
            </button>
          ) : (
            <>
              <label>
                AI can change
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value as Scope)}
                >
                  {Object.keys(scopes).map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className={css.primary}
                onClick={generate}
                disabled={brief.trim().length < 3 || busy}
              >
                {busy ? "Designing…" : "Suggest with AI"}
              </button>
              <p className={css.help}>
                AI receives your brief, store name, market and visual settings.
                Leave out private details. Products and prices stay unchanged.
              </p>
            </>
          )}
          {message && (
            <p role="alert" className={ui.note}>
              {message}
            </p>
          )}
          <div className={ui.examples}>
            <strong>Exact edits</strong>
            <p className={css.help}>
              Try these locally without using an AI request. Combine
              instructions with “and” or use a hex colour.
            </p>
            {examples.map((x) => (
              <button
                key={x}
                type="button"
                onClick={() => {
                  setBrief(x);
                  briefBox.current?.scrollIntoView({ block: "center" });
                  setMessage("");
                }}
              >
                {x}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
