import type { RequiredLocation } from "./review-alternative";
import css from "./SentenceReview.module.css";

// Local review cues only. They do not classify meaning or establish safety.
// Normalize a temporary string only, never the merchant's actual wording.
const cue =
  /\b(?:warnings?|caution|danger|hazard(?:ous)?|flammable|allergens?|choking|avoid|never|do\s+not|don['’]t|must\s+not|not\s+(?:for|suitable|intended)|keep\s+(?:away|out\s+of)|adult\s+supervision|use\s+only|care\s+instructions?|hand[ -]wash|dry[ -]clean|wash\s+separately|rinse\s+thoroughly)\b/iu;
const additionalCues = [
  // Spanish, French, Portuguese, German and Italian.
  /(?:^|[^\p{L}\p{M}])(?:advertencia|atención|peligro|precaución|no usar|mantener fuera|lavar a mano|avertissement|attention|danger|ne pas|tenir hors de|laver à la main|atenção|perigo|não usar|manter fora|warnung|gefahr|vorsicht|nicht verwenden|handwäsche|avvertenza|attenzione|pericolo|non usare)(?![\p{L}\p{M}])/iu,
  // Arabic, Hindi, Malayalam, Tamil.
  /(?:تحذير|خطر|تنبيه|لا تستخدم|يحفظ بعيدا|يبقى بعيدا|قابل للاشتعال)/u,
  /(?:चेतावनी|सावधान|खतरा|ख़तरा|दूर रखें|उपयोग न करें|ज्वलनशील)/u,
  /(?:മുന്നറിയിപ്പ്|ശ്രദ്ധിക്കുക|അപകടം|ഉപയോഗിക്കരുത്|അകറ്റി വയ്ക്കുക|അകറ്റിവയ്ക്കുക|അകറ്റി സൂക്ഷിക്കുക)/u,
  /(?:எச்சரிக்கை|ஆபத்து|பயன்படுத்த வேண்டாம்|கவனம்)/u,
  // Chinese and Japanese, including common traditional characters.
  /(?:警告|注意|危险|危險|禁止|请勿|請勿|切勿|远离|遠離|易燃|危険|使用しない|使用禁止)/u,
  /[⚠☠]/u,
];
export function possibleWarning(text: string) {
  const normalized = text
    .normalize("NFKC")
    .replace(
      /[\u0640\u064b-\u065f\u0670\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu,
      "",
    )
    .replace(/[‐‑‒–—]/gu, "-")
    .replace(/\s+/gu, " ");
  return (
    cue.test(normalized) ||
    additionalCues.some((pattern) => pattern.test(normalized))
  );
}

type Props = {
  rows: readonly string[];
  selected: readonly number[];
  previous?: readonly number[];
  onKeep?: (index: number) => void;
};

export function SentenceReview({ rows, selected, previous, onKeep }: Props) {
  const current = new Set(selected);
  const prior = previous && new Set(previous);
  const indexed = rows.map((text, index) => ({ text, index }));
  const omitted = indexed.filter((row) => !current.has(row.index));
  const added = prior
    ? indexed.filter((row) => current.has(row.index) && !prior.has(row.index))
    : [];
  const warnings = omitted.filter((row) => possibleWarning(row.text));
  const other = omitted.filter((row) => !possibleWarning(row.text));
  if (!omitted.length && !added.length) return null;
  function omission(
    { index, text }: { index: number; text: string },
    flagged: boolean,
  ) {
    return (
      <div key={index} className={css.row}>
        <strong>{`Sentence ${index + 1}${prior?.has(index) ? " · Newly omitted" : ""}`}</strong>
        <p dir="auto" data-omitted-index={index}>
          {flagged ? <mark>{text}</mark> : text}
        </p>
        {onKeep && (
          <button
            type="button"
            onClick={() => onKeep(index)}
          >{`Keep sentence ${index + 1}`}</button>
        )}
      </div>
    );
  }
  return (
    <section className={css.review} aria-label="Review sentence changes">
      {added.length > 0 && (
        <div>
          <h4>Added back</h4>
          {added.map(({ index, text }) => (
            <p key={index} dir="auto">
              <ins data-added-index={index}>{text}</ins>
            </p>
          ))}
        </div>
      )}
      {warnings.length > 0 && (
        <div className={css.caution}>
          <h4 role="status">Possible warning or care instruction left out</h4>
          {warnings.map((row) => omission(row, true))}
        </div>
      )}
      {other.length > 0 && (
        <details>
          <summary>{`${warnings.length ? "Other omitted sentences" : "Omitted sentences"} (${other.length})`}</summary>
          {other.map((row) => omission(row, false))}
        </details>
      )}
      {omitted.length > 0 && (
        <p className={css.note}>
          Check all omitted text. Keyword hints can miss important details.
        </p>
      )}
    </section>
  );
}

type Placement = {
  text: string;
  matches: readonly RequiredLocation[];
  current: number;
  onLocate: (index: number) => void;
};

export type RestorePosition = "start" | "end";
export type RestorePreview = {
  text: string;
  position: RestorePosition;
  inserted: string;
  limit: number;
  canSwitch: boolean;
  redo?: boolean;
  onPosition: (position: RestorePosition) => void;
};

type RequiredProps = {
  lengthWarning?: string;
  restoration?: RestorePreview;
  placement?: Placement;
  rows: readonly string[];
  required: readonly string[];
  missing: readonly string[];
  onChange: (row: string, checked: boolean) => void;
  onRestore?: () => void;
};

export function RequiredWording({
  rows,
  required,
  missing,
  onChange,
  onRestore,
  lengthWarning,
  restoration,
  placement,
}: RequiredProps) {
  if (!rows.length) return null;
  return (
    <section className={css.review} aria-label="Required wording">
      <details>
        <summary>Keep wording from Before ({required.length})</summary>
        <p>
          Select sentences that must stay in this edit. Exact wording is checked
          only in this open review.
        </p>
        {rows.map((row, i) => (
          <label className={css.required} key={i}>
            <input
              type="checkbox"
              data-required={i}
              checked={required.includes(row)}
              onChange={(event) => onChange(row, event.target.checked)}
            />
            <span dir="auto">{row}</span>
          </label>
        ))}
      </details>
      {missing.length > 0 ? (
        <div className={css.caution}>
          <h4 role="status">Approval paused. Required wording is missing.</h4>
          {missing.map((row, i) => (
            <p dir="auto" key={i} data-missing={i}>
              <mark>{row}</mark>
            </p>
          ))}
          {lengthWarning && !restoration && (
            <p
              role="status"
              className={css.lengthWarning}
              data-length-warning="editor"
            >
              {lengthWarning}
            </p>
          )}
          {restoration && onRestore && (
            <section className={css.restore} aria-label="Restoration preview">
              <h4>Restoration preview</h4>
              {restoration.canSwitch && (
                <div
                  className={css.jump}
                  role="group"
                  aria-label="Placement of required wording"
                >
                  <button
                    type="button"
                    aria-pressed={restoration.position === "start"}
                    onClick={() => restoration.onPosition("start")}
                  >
                    At start
                  </button>
                  <button
                    type="button"
                    aria-pressed={restoration.position === "end"}
                    onClick={() => restoration.onPosition("end")}
                  >
                    At end
                  </button>
                </div>
              )}
              <p
                dir="auto"
                className={css.preview}
                data-placement="restoration"
              >
                {restoration.position === "end"
                  ? restoration.text.slice(0, -restoration.inserted.length)
                  : ""}
                <ins>{restoration.inserted}</ins>
                {restoration.position === "start"
                  ? restoration.text.slice(restoration.inserted.length)
                  : ""}
              </p>
              <span role="status">
                {`${restoration.text === restoration.inserted ? "Required wording only" : restoration.position === "start" ? "Insert at start" : "Insert at end"} · ${restoration.text.length} / ${restoration.limit}. Review before applying.`}
              </span>
            </section>
          )}
          {onRestore && (
            <button type="button" onClick={onRestore}>
              {restoration?.redo
                ? "Redo restoration"
                : "Restore required wording"}
            </button>
          )}
          <p className={css.note}>
            Keep the exact sentences in your text or uncheck them above.
          </p>
        </div>
      ) : required.length > 0 ? (
        <p role="status">All selected sentences are present.</p>
      ) : null}
      {placement && placement.matches.length > 0 && (
        <details className={css.placement}>
          <summary>{`Required wording in context (${placement.matches.length})`}</summary>
          <p dir="auto" className={css.preview} data-placement="text">
            {placement.matches.map((match, index) => (
              <span key={match.start}>
                {placement.text.slice(
                  index === 0 ? 0 : placement.matches[index - 1].end,
                  match.start,
                )}
                <mark
                  data-match={index}
                  data-current={placement.current === index}
                >
                  {placement.text.slice(match.start, match.end)}
                </mark>
              </span>
            ))}
            {placement.text.slice(
              placement.matches[placement.matches.length - 1].end,
            )}
          </p>
          <div className={css.jump}>
            <button
              type="button"
              onClick={() =>
                placement.onLocate(
                  (placement.current + 1) % placement.matches.length,
                )
              }
            >
              {placement.matches.length === 1
                ? "Select in editor"
                : placement.current < 0
                  ? "Select first match"
                  : "Select next match"}
            </button>
            <span role="status">
              {placement.matches[placement.current]
                ? `Match ${placement.current + 1} of ${placement.matches.length} · Sentence ${placement.matches[placement.current].sentence}`
                : "Review each highlighted sentence in context."}
            </span>
          </div>
        </details>
      )}
    </section>
  );
}
