import css from "./WordingChoice.module.css";
type CombinedChoice = {
  text: string;
  inserted: string;
  omitted?: string;
  omissionReviewed: boolean;
  onReviewOmission: (checked: boolean) => void;
  position: "start" | "end";
  limit: number;
  canSwitch: boolean;
  onPosition: (position: "start" | "end") => void;
  onApply: () => void;
};

function CombinedPreview({ choice }: { choice: CombinedChoice }) {
  const { text, position, inserted, limit } = choice;
  const start = position === "start";
  const title = choice.omitted
    ? "Shorter suggestion with required wording"
    : "Suggestion with required wording";
  return (
    <section className={css.combined} aria-label={title}>
      <h5>{title}</h5>
      {choice.omitted && (
        <div className={css.omission}>
          <strong>Left out of this shorter version</strong>
          <p dir="auto" data-combined="omitted">
            <del>{choice.omitted}</del>
          </p>
          <small>
            Check for warnings, care instructions and other conditions in every
            language. Automatic hints can miss them.
          </small>
        </div>
      )}
      {choice.canSwitch && (
        <div
          className={css.positions}
          role="group"
          aria-label="Where to add missing sentences"
        >
          <button
            type="button"
            aria-pressed={start}
            onClick={() => choice.onPosition("start")}
          >
            At start
          </button>
          <button
            type="button"
            aria-pressed={!start}
            onClick={() => choice.onPosition("end")}
          >
            At end
          </button>
        </div>
      )}
      <p dir="auto" data-combined="preview">
        {start ? "" : text.slice(0, -inserted.length)}
        <ins>{inserted}</ins>
        {start ? text.slice(inserted.length) : ""}
      </p>
      <small role="status">{`Required wording added at the ${position} · ${text.length} / ${limit}. Review the full text.`}</small>
      {choice.omitted && (
        <label className={css.reviewOmission}>
          <input
            type="checkbox"
            checked={choice.omissionReviewed}
            onChange={(event) => choice.onReviewOmission(event.target.checked)}
          />
          <span>I reviewed the text left out of this version.</span>
        </label>
      )}
    </section>
  );
}

type WordingCheck = {
  sentence: string;
  current: boolean;
  suggested: boolean;
};

function RequirementComparison({
  checks,
}: {
  checks: readonly WordingCheck[];
}) {
  const missing = checks.filter((row) => !row.suggested).length;
  const missingCurrent = checks.some((row) => !row.current);
  return (
    <section
      className={css.requirements}
      aria-label="Required wording comparison"
    >
      <h5 role="status">
        {missing === 0
          ? "The suggestion includes all required wording."
          : missing === 1
            ? "The suggestion is missing one required sentence."
            : `The suggestion is missing ${missing} required sentences.`}
      </h5>
      <ul>
        {checks.map(({ sentence, current, suggested }) => (
          <li key={sentence}>
            <strong className={suggested ? css.present : css.absent}>
              {suggested
                ? current
                  ? "In both versions"
                  : "Only in the suggestion"
                : current
                  ? "Only in your current wording"
                  : "Missing from both versions"}
            </strong>
            <p dir="auto">{sentence}</p>
          </li>
        ))}
      </ul>
      {(missing > 0 || missingCurrent) && (
        <small>
          You can edit either version. Missing required wording pauses approval.
        </small>
      )}
    </section>
  );
}

export function WordingChoice({
  current,
  suggestion,
  checks,
  previousOmission,
  lengthWarning,
  warningInEnding,
  flaggedEnding,
  combined,
  onChoose,
}: {
  current: string;
  suggestion: string;
  checks?: readonly WordingCheck[];
  previousOmission?: string;
  lengthWarning?: string;
  warningInEnding?: boolean;
  flaggedEnding?: string;
  combined?: CombinedChoice;
  onChoose: (useSuggestion: boolean) => void;
}) {
  const ending =
    previousOmission && suggestion.endsWith(previousOmission)
      ? previousOmission
      : undefined;
  return (
    <section className={css.choice} aria-label="Compare wording">
      <h4 role="status">
        {ending
          ? "Your shorter wording is unchanged. The highlighted ending was left out."
          : "Your text is unchanged. Choose which version to review."}
      </h4>
      <div className={css.versions}>
        <div>
          <strong>Current wording</strong>
          <p dir="auto">{current || <em>No wording yet</em>}</p>
        </div>
        <div>
          <strong>{ending ? "Full AI suggestion" : "AI suggestion"}</strong>
          <p dir="auto" data-full-suggestion={ending ? "review" : undefined}>
            {ending ? (
              <>
                {suggestion.slice(0, -ending.length)}
                <mark>{ending}</mark>
              </>
            ) : (
              suggestion
            )}
          </p>
        </div>
      </div>
      {checks?.length ? <RequirementComparison checks={checks} /> : null}
      {lengthWarning && (
        <p
          role="status"
          className={css.lengthWarning}
          data-length-warning="suggestion"
        >
          {lengthWarning}
          {warningInEnding &&
            " A shorter version could leave out a warning or care instruction. Review the text manually."}
        </p>
      )}
      {warningInEnding && flaggedEnding && (
        <div className={css.omission}>
          <strong>Possible warning or care instruction</strong>
          <p dir="auto" data-combined="flagged">
            <mark>{flaggedEnding}</mark>
          </p>
        </div>
      )}
      {combined ? (
        <CombinedPreview choice={combined} />
      ) : !ending && !lengthWarning && checks?.some((row) => !row.suggested) ? (
        <small>
          No new version with all required wording fits the review rules. You
          can edit the text manually.
        </small>
      ) : null}
      <div className={css.buttons}>
        <button
          type="button"
          autoFocus={!!ending}
          onClick={() => onChoose(false)}
        >
          {ending ? "Keep shorter wording" : "Keep current wording"}
        </button>
        <button type="button" onClick={() => onChoose(true)}>
          {ending ? "Use full suggestion" : "Use suggestion"}
        </button>
        {combined && (
          <button
            type="button"
            disabled={!!combined.omitted && !combined.omissionReviewed}
            onClick={combined.onApply}
          >
            {combined.omitted
              ? "Use shorter suggestion with required wording"
              : "Use suggestion with required wording"}
          </button>
        )}
      </div>
      <small>Choosing wording does not save or publish anything.</small>
    </section>
  );
}
