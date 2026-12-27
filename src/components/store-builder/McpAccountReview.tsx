"use client";
import { useState, useRef, useEffect } from "react";
import { StoreConversation } from "./StoreConversation";
import {
  beginAccountReview,
  saveAccountProposal,
} from "@/app/dropship/store-builder/proposal-actions";
import { snapshot, type AccountReview } from "@/lib/store-mcp-review";
import type { PreviewOptions } from "@/lib/store-mcp-proposal";
import { readDraft } from "@/lib/store-builder";
import css from "./McpStorePreview.module.css";

export function ReviewButton({
  options,
  revision,
  open,
}: {
  options: PreviewOptions;
  revision: number;
  open: (r: AccountReview) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  async function start() {
    if (busy) return;
    setBusy(true);
    setError(false);
    const review = await beginAccountReview(options, revision).catch(
      () => null,
    );
    if (!active.current) return;
    if (review) open(review);
    else {
      setBusy(false);
      setError(true);
    }
  }
  return (
    <div className={css.handoff}>
      <div>
        <strong>Make this design your own</strong>
        <p>
          Compare with your saved draft and refine it in My Account. Opening the
          review saves nothing.
        </p>
      </div>
      <button type="button" onClick={start} disabled={busy}>
        {busy ? "Checking your draft…" : "Review in My Account"}
      </button>
      {error && (
        <p role="alert">
          Could not verify this proposal. Recheck stock and delivery. Your saved
          UK draft must contain only the selected dispenser.
        </p>
      )}
    </div>
  );
}
export function AccountReviewPanel({
  review,
  close,
}: {
  review: AccountReview;
  close: () => void;
}) {
  const [done, setDone] = useState(0);
  const [saving, setSaving] = useState(false);
  const top = useRef<HTMLElement>(null);
  useEffect(() => {
    top.current?.focus();
    top.current?.scrollIntoView({ block: "start" });
  }, [done]);
  return (
    <section
      aria-label="Merchant draft review"
      ref={top}
      tabIndex={-1}
      className={css.panel}
      style={{ scrollMarginTop: 90 }}
    >
      <div className={css.review}>
        <div className={css.head}>
          <div>
            <p>My Account · {review.draft.name}</p>
            <h2>{done ? "Private draft saved" : "Review draft changes"}</h2>
          </div>
          <strong>Checkout off</strong>
        </div>
        {done ? (
          <>
            <p role="status">
              Saved revision {done}. Your published store is unchanged.
            </p>
            <a className={css.access} href="/dropship/store-builder">
              Open Store Builder
            </a>
          </>
        ) : (
          <>
            <p>
              Revision {review.revision} · DS-000056-01 · {review.stock}{" "}
              sellable · UK
            </p>
            <p>
              ChatGPT has read-only access. Only you can approve a draft here.
              This will not publish your store or change My Products.
            </p>
            <button type="button" disabled={saving} onClick={close}>
              Back to private preview
            </button>
          </>
        )}
      </div>
      {!done && (
        <StoreConversation
          draft={review.draft}
          accountReview={review}
          countryLabel="United Kingdom"
          products={[review.item]}
          shipping={new Map([[review.item.id, review.delivery]])}
          phase="ready"
          canEdit
          onApply={async (next, turns) => {
            setSaving(true);
            try {
              const result = await saveAccountProposal({
                approved: true,
                revision: review.revision,
                options: review.options,
                expected: snapshot(review),
                proposal: JSON.stringify(readDraft(next)),
                turns,
              });
              if (!result.ok) throw Error(result.message);
              setDone(result.revision);
              return true;
            } finally {
              setSaving(false);
            }
          }}
        />
      )}
    </section>
  );
}
