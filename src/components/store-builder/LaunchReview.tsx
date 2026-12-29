"use client";
import { useState, useRef } from "react";
import { launchChecks, type Difference } from "@/lib/store-review";
import { reviewWebsite } from "@/app/dropship/store-builder/review-actions";
import type { Draft, Review } from "@/lib/store-builder";
import css from "./LaunchReview.module.css";

function Cell({ field, label }: { field: Difference["after"]; label: string }) {
  return (
    <div className={css.cell}>
      <small>{label}</small>
      {!field?.value ? (
        <span className={css.muted}>None</span>
      ) : field.image ? (
        <img
          src={field.image}
          referrerPolicy="no-referrer"
          alt={label + " " + field.value}
          loading="lazy"
        />
      ) : (
        <span>{field.value}</span>
      )}
    </div>
  );
}

export function LaunchReview({
  draft,
  review,
  phase,
  enabled,
  onReview,
}: {
  draft: Draft;
  review: Review;
  phase: string;
  enabled: boolean;
  onReview?: (revision: number | null, previous?:string[], removed?:string[]) => void;
}) {
  const checks = launchChecks(draft, review, phase);
  const pending = checks.filter((x) => !x.ok);
  const [result, setResult] =
    useState<Awaited<ReturnType<typeof reviewWebsite>>>();
  const [all, setAll] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const generation = useRef(0);
  const open = async () => {
    const ticket = ++generation.current;
    onReview?.(null);
    setResult(undefined);
    setAll(false);
    if (!dialog.current?.open) dialog.current?.showModal();
    const response = await reviewWebsite(draft).catch(() => ({
      ok: false as const,
      message: "Unable to check this draft. Please retry.",
    }));
    if (ticket === generation.current) {
      setResult(response);

    }
  };
  const changes = result?.ok ? result.rows.filter((r) => r.changed) : [];
  return (
    <section id="setup-review" tabIndex={-1} className={css.panel} aria-label="Pre-publish checks">
      <div className={css.bar}>
        <h3>Draft checklist</h3>
        <span>
          {checks.length - pending.length} of {checks.length} complete
        </span>
      </div>
      <ul className={css.checks}>
        {checks.map((c) => (
          <li key={c.label} data-ok={c.ok}>
            <b aria-hidden>{c.ok ? "✓" : "!"}</b>
            <span>
              {c.label}
              {!c.ok && <small>{c.fix}</small>}
            </span>
          </li>
        ))}
      </ul>
      <button
        className={css.review}
        type="button"
        disabled={!enabled || !!pending.length}
        onClick={open}
      >
        Review saved website <span aria-hidden>↗</span>
      </button>
      <p className={css.note}>
        Compare what shoppers see with your saved draft. This check won’t save
        or publish anything.
      </p>
      <dialog
        className={css.modal}
        ref={dialog}
        aria-label="Website review"
        onClose={() => {
          generation.current++;
          setResult(undefined);
        }}
      >
        <header className={css.head}>
          <div>
            <small>Private review · Checkout off</small>
            <h2>Website review</h2>
          </div>
          <button type="button" onClick={() => dialog.current?.close()}>
            Close
          </button>
        </header>
        {!result ? (
          <p className={css.status} role="status">
            Checking saved products, stock and website details…
          </p>
        ) : !result.ok ? (
          <div className={css.status}>
            <p role="alert">{result.message}</p>
            <button type="button" onClick={open}>
              Check again
            </button>
          </div>
        ) : (
          <>
            <div className={css.overview}>
              <h3>Published {result.previous.length} → Draft {result.count}</h3>
              <p>{result.additions.length} added · {result.removed.length} removed · {result.repriced} repriced{result.reordered ? " · Order changed" : ""}</p>
              {result.removed.length>0 && <div role="alert" className="my-2 rounded-lg bg-red-50 p-3 text-sm text-red-900">
                <strong>Publishing removes {result.removed.length} products</strong>
                <ul>{result.removed.map(p=><li key={p.id}>{p.title}</li>)}</ul>
              </div>}
              {result.additions.length>0 && <details><summary>Added products ({result.additions.length})</summary>{result.additions.map((name,i)=><p key={i}>{name}</p>)}</details>}
              {result.filtered && <p>Some public listings are unavailable. The field comparison shows website settings only. Check all saved listings before publishing.</p>}
              <h3>
                {!result.published
                  ? "First publication"
                  : changes.length
                    ? changes.length +
                      " changed " +
                      (changes.length === 1 ? "field" : "fields")
                    : "No differences found"}
              </h3>
              <p>
                Draft {result.revision} · {result.count} eligible{" "}
                {result.count === 1 ? "product" : "products"} · Stock checked{" "}
                {new Date(result.checkedAt).toLocaleTimeString()}
              </p>
              <p>
                {result.published
                  ? "Products are matched by product ID."
                  : "This saved draft has no public catalogue yet."}{" "}
                Publishing requires separate approval.
              </p>
              <div className={css.actions}>
                {result.published && changes.length > 0 && (
                  <button
                    type="button"
                    aria-pressed={all}
                    onClick={() => {setAll(!all);const group=dialog.current?.querySelector("details[data-fields]");if(group)group.setAttribute("open","")}}
                  >
                    {all ? "Changes only" : "Show all fields"}
                  </button>
                )}
                <button type="button" onClick={open}>
                  Check again
                </button>
              </div>
            </div>
            <details data-fields><summary className="grid min-h-12 cursor-pointer items-center px-4 font-semibold">Compare individual fields ({all || !changes.length ? result.rows.length : changes.length})</summary>
            <div className={css.table}>
              {(all || !changes.length ? result.rows : changes).map((r) => (
                <article
                  key={r.label}
                  className={css.row}
                  data-pair={result.published}
                >
                  <h4>
                    {r.label}
                    {r.changed && result.published && <small>Changed</small>}
                  </h4>
                  {result.published && (
                    <Cell field={r.before} label="Public website" />
                  )}
                  <Cell field={r.after} label="Saved draft" />
                </article>
              ))}
            </div></details>
            <button type="button" className={css.review} onClick={()=>{
              onReview?.(result.revision,result.previous,result.removed.map(p=>p.id));
              dialog.current?.close();
            }}>Finish review of draft {result.revision}</button>
          </>
        )}
      </dialog>
    </section>
  );
}
