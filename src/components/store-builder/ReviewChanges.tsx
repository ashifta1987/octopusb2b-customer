import { reviewChanges } from "./review-changes";
import css from "./ReviewChanges.module.css";

type Inputs = Parameters<typeof reviewChanges>;
export function ReviewChanges({
  context,
  snapshot,
  edit,
}: {
  context: Inputs[0];
  snapshot: Inputs[1];
  edit: Inputs[2];
}) {
  const diff = reviewChanges(context, snapshot, edit);
  if (!diff) return null;
  if (diff.kind === "move")
    return (
      <p className={css.move}>
        The Products section moves from position {diff.from} to {diff.to}.
      </p>
    );
  if (diff.kind === "long")
    return (
      <p className={css.move}>
        This edit is too long to highlight. Compare the complete Before and
        After text above.
      </p>
    );
  return (
    <details className={css.panel}>
      <summary>What changed?</summary>
      <div className={css.legend} aria-hidden="true">
        <del>Removed</del>
        <ins>Added</ins>
      </div>
      <div className={css.text} dir="auto">
        {diff.segments.map(({ kind, text }, i) =>
          kind === "same" ? (
            text
          ) : kind === "added" ? (
            <ins key={i}>
              <span className={css.sr}> Added </span>
              {text}
            </ins>
          ) : (
            <del key={i}>
              <span className={css.sr}> Removed </span>
              {text}
            </del>
          ),
        )}
      </div>
    </details>
  );
}
