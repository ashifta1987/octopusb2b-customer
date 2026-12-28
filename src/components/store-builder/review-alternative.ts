import { isCurrentReview, type reviewChanges } from "./review-changes.ts";

type Context = Parameters<typeof reviewChanges>[0];
type Snapshot = Parameters<typeof reviewChanges>[1] & {
  target: { season: string };
  posts: ReadonlyArray<{ channel: string; date: string }>;
};

// Keep temporary editor state bounded independently of the application's
// smaller save limits. Both measure UTF-16 units, as textarea offsets do.
export const localTextLimit = 4000;
const clusters =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : undefined;

const sentences =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "sentence" })
    : undefined;

function completeSentence(text: string) {
  return (
    /[.!?。！？؟।॥][\p{Pe}\p{Pf}"']*$/u.test(text) && /[\p{L}\p{N}]/u.test(text)
  );
}

// Never hide an unrecognized fragment or silently truncate the list.
// Bound the number of interactive rows in the small review dialog.
export function sentenceOptions(text: string, limit: number) {
  if (
    !sentences ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    text.length > localTextLimit ||
    text.trim().length <= limit
  )
    return;
  const rows: string[] = [];
  for (const part of sentences.segment(text)) {
    const sentence = part.segment.trim();
    if (!sentence) continue;
    if (rows.length >= 24 || !completeSentence(sentence)) return;
    rows.push(sentence);
  }
  if (rows.length < 2 || !rows.some((row) => row.length <= limit)) return;
  return rows;
}

// Match row indices, not text. Duplicated sentences are distinct choices.
// Source order remains stable regardless of the order of the clicks.
export function chosenWording(
  rows: readonly string[],
  indices: readonly number[],
) {
  if (
    !indices.length ||
    indices.length > rows.length ||
    indices.some(
      (index) =>
        !Number.isSafeInteger(index) || index < 0 || index >= rows.length,
    )
  )
    return;
  const chosen = new Set(indices);
  if (chosen.size !== indices.length) return;
  return rows.filter((_, i) => chosen.has(i)).join(" ");
}

// Return only an exact prefix ending at a detected sentence boundary.
// Keep the full omitted suffix for review. A paragraph break alone is
// insufficient. No hard cut or generated ellipsis is permitted.
export function fittingSentences(text: string, limit: number) {
  if (
    !sentences ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    text.length <= limit ||
    text.length > localTextLimit ||
    text.trim().length <= limit
  )
    return;
  let end = 0;
  for (const part of sentences.segment(text)) {
    const sentence = part.segment.trimEnd();
    const boundary = part.index + sentence.length;
    if (boundary > limit) break;
    if (!completeSentence(sentence)) break;
    end = boundary;
  }
  if (!end) return;
  const kept = text.slice(0, end);
  const omitted = text.slice(end);
  if (!omitted.trim() || kept.trim() !== kept) return;
  return { kept, omitted };
}

export function overflowStart(text: string, limit: number) {
  if (
    !clusters ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    text.length <= limit ||
    text.length > localTextLimit
  )
    return;
  // Select the complete character when it straddles the save boundary.
  return clusters.segment(text).containing(limit)?.index;
}

// Preserve ordinary spaces except where search snippets collapse them.
// Convert each group of pasted tabs and
// line breaks, including adjacent spaces, to one space. The proposal validator
// trims both ends, so preview the same string the application would save.
export function singleLine(text: string, search = false) {
  if (!/[\t\r\n]/.test(text)) return;
  if (search) return text.replace(/[ \t\r\n]+/g, " ").trim();
  return text
    .replace(/[ \t\r\n]+/g, (group) => (/[\t\r\n]/.test(group) ? " " : group))
    .trim();
}

// A single in-memory alternative lives only in its originating modal.
// Match the actual snapshot by identity, including approvals that were reloaded
// with the same visible wording and version.
export type PendingAlternative = {
  snapshot: Snapshot;
  slot: number;
  original: string;
  suggestion: string;
  formatting?: true;
  shortenTo?: number;
  selectedSentences?: readonly number[];
};
function sameEditor(
  entry: PendingAlternative,
  context: Context,
  snapshot: Snapshot,
  slot: number,
) {
  if (
    entry.snapshot !== snapshot ||
    entry.slot !== slot ||
    snapshot.target.tactic === "order" ||
    !Number.isInteger(slot)
  )
    return false;
  if (snapshot.target.tactic === "social") {
    const channel = snapshot.posts[slot]?.channel;
    if (!channel || channel === "homepage") return false;
  } else if (slot !== 0) return false;
  return isCurrentReview(context, snapshot);
}

export function alternativeFor(
  pending: PendingAlternative | undefined,
  context: Context,
  snapshot: Snapshot,
  slot: number,
  current: string,
) {
  if (
    !pending ||
    !sameEditor(pending, context, snapshot, slot) ||
    pending.original !== current ||
    (pending.shortenTo !== undefined
      ? pending.selectedSentences
        ? chosenWording(
            sentenceOptions(current, pending.shortenTo) ?? [],
            pending.selectedSentences,
          ) !== pending.suggestion
        : fittingSentences(current, pending.shortenTo)?.kept !==
          pending.suggestion
      : pending.formatting
        ? singleLine(current, snapshot.target.tactic === "search") !==
          pending.suggestion
        : pending.suggestion.trim() === current.trim())
  )
    return;
  return pending.suggestion;
}

// Keep only the last accepted pair. This never contains authorization to save.
// Snapshot identity catches a reload even when the draft has identical content.
export function rememberWording(pending: PendingAlternative, source: string) {
  const { snapshot, slot } = pending;
  const post = snapshot.posts[slot];
  return {
    ...pending,
    source,
    version: snapshot.version,
    product: snapshot.item.id,
    date: post?.date,
    channel: post?.channel,
    season: snapshot.target.season,
  };
}

export type WordingHistory = ReturnType<typeof rememberWording> & {
  cleared?: true;
  pasted?: true;
};

// Recover the previously selected indices, including the exact occurrence
// when two rows have identical text. For a simple prefix, only preselect
// rows when joining them exactly recreates the wording already in the editor.
export function priorSentences(history: WordingHistory, current: string) {
  if (!history.shortenTo || history.suggestion !== current) return;
  const rows = sentenceOptions(history.original, history.shortenTo);
  if (!rows) return;
  const selected = history.selectedSentences
    ? [...history.selectedSentences]
    : [];
  if (!history.selectedSentences) {
    if (fittingSentences(history.original, history.shortenTo)?.kept !== current)
      return;
    for (let i = 0; i < rows.length; i++) {
      selected.push(i);
      if (chosenWording(rows, selected) === current) break;
    }
  }
  if (chosenWording(rows, selected) !== current) return;
  return { rows, selected, original: history.original };
}

export function wordingStep(
  history: WordingHistory | undefined,
  context: Context,
  snapshot: Snapshot,
  slot: number,
  text: string,
) {
  if (
    !history ||
    history.product !== snapshot.item.id ||
    history.version !== snapshot.version ||
    history.season !== snapshot.target.season ||
    history.date !== snapshot.posts[slot]?.date ||
    history.channel !== snapshot.posts[slot]?.channel
  )
    return;
  // A local paste or deletion is reversible only while the current value
  // exactly matches that input event, even if just the spacing changed.
  if (history.cleared || history.pasted) {
    if (
      !sameEditor(history, context, snapshot, slot) ||
      text !== history.suggestion ||
      text === history.original ||
      text.length > localTextLimit ||
      history.original.length > localTextLimit ||
      (history.cleared && (text !== "" || !history.original.trim())) ||
      (history.pasted && text === "")
    )
      return;
    return {
      action: "undo" as const,
      text: history.original,
      source: history.source,
    };
  }
  if (!alternativeFor(history, context, snapshot, slot, history.original))
    return;
  // An unfinished or empty merchant draft is still recoverable. The
  // application's normal validation runs independently before any save.
  if (text === history.suggestion)
    return {
      action: "undo" as const,
      text: history.original,
      source: history.source,
    };
  if (text === history.original)
    return {
      action: "redo" as const,
      text: history.suggestion,
      source:
        history.formatting || history.shortenTo
          ? history.source
          : "AI suggestion",
    };
}

// Exact sentence matches only. Substrings and paraphrases do not establish
// that the same qualification or instruction was retained.
export type RequiredLocation = {
  start: number;
  end: number;
  sentence: number;
};

// The editor measures UTF-16 offsets. Keep these on the raw editor value
// so leading whitespace, emoji and repeated wording select the right range.
function sentenceRanges(text: string) {
  const rows: RequiredLocation[] = [];
  if (!sentences || text.length > localTextLimit) return rows;
  for (const part of sentences.segment(text)) {
    const word = part.segment.trim();
    if (!word) continue;
    const start =
      part.index + part.segment.length - part.segment.trimStart().length;
    rows.push({ start, end: start + word.length, sentence: rows.length + 1 });
  }
  return rows;
}

function sentenceSet(text: string) {
  return new Set(
    sentenceRanges(text).map((row) => text.slice(row.start, row.end)),
  );
}

export function requiredLocations(required: readonly string[], text: string) {
  if (!required.length) return [];
  const selected = new Set(required);
  return sentenceRanges(text).filter((row) =>
    selected.has(text.slice(row.start, row.end)),
  );
}

export function savedSentenceOptions(before: string) {
  const rows = [...sentenceSet(before)];
  return rows.length <= 24 ? rows : [];
}

export function missingSentences(
  required: readonly string[],
  proposed: string,
) {
  if (!required.length) return [];
  const included = sentenceSet(proposed);
  return required.filter((row) => !included.has(row));
}

// Use the same joining rules for the actual proposal and the length hint.
// This function never decides if the text is valid for the private draft.
export function assembleRequired(
  base: string,
  omitted: readonly string[],
  position: "start" | "end",
) {
  const inserted = omitted.join(" ");
  const current = base.trim();
  const text = (
    position === "start" ? [inserted, current] : [current, inserted]
  )
    .filter(Boolean)
    .join(" ");
  return { inserted, text };
}

export function restorationLengthWarning(
  base: string,
  omitted: readonly string[],
  limit: number,
) {
  if (!omitted.length || !Number.isSafeInteger(limit) || limit < 1) return;
  const { inserted, text } = assembleRequired(base, omitted, "end");
  const excess = text.length - limit;
  if (!inserted || excess <= 0) return;
  // One separating space is needed only when both parts are nonempty.
  const available = limit - inserted.length - 1;
  const count = `With missing wording · ${text.length} / ${limit} · ${excess} over.`;
  if (inserted.length > limit)
    return `${count} The missing sentences alone use ${inserted.length} characters when joined with spaces. Shortening the rest cannot make this insertion fit.`;
  if (available < 1)
    return `${count} The missing wording leaves no room for other text and a separating space.`;
  return `${count} Keep the rest to ${available} ${available === 1 ? "character" : "characters"} or fewer to leave room for the missing wording and a space. Some symbols count more than once.`;
}

// Reserve the joining space and all missing wording first. A fallback is
// useful only if both the retained and omitted portions are complete sentences.
// Require exact source slices and keep every required match already present.
export function openingForRequirements(
  suggestion: string,
  required: readonly string[],
  limit: number,
) {
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    suggestion.trim() !== suggestion ||
    suggestion.length > limit ||
    !required.length
  )
    return;
  const missing = missingSentences(required, suggestion);
  if (!missing.length) return;
  const room = limit - missing.join(" ").length - 1;
  if (!sentenceOptions(suggestion, room)) return;
  const opening = fittingSentences(suggestion, room);
  if (!opening) return;
  const lost = missingSentences(required, opening.kept);
  if (lost.some((sentence) => !missing.includes(sentence))) return;
  return opening;
}
