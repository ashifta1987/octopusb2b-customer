// Presentation only. Existing authorized preview and proposal checks remain the source of truth.
type ReviewContext = { ready: boolean; scope: string; revision: number };
type ReviewSnapshot = {
  draft: { productIds: string[]; prices: Record<string, number> };
  target: { scope: string; revision: number; tactic: string };
  item: { id: string; priceCents: number };
  version: number;
};
export type Segment = { kind: "same" | "added" | "removed"; text: string };
type Summary =
  | { kind: "move"; from: number; to: number }
  | { kind: "long" }
  | { kind: "text"; segments: Segment[] };

// Group words, keep punctuation and whitespace exactly, and preserve composed emoji.
const parts =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("en", { granularity: "word" })
    : undefined;
const tokenize = (text: string, parser: Intl.Segmenter) =>
  Array.from(parser.segment(text), (part) => part.segment);

function compareText(before: string, after: string): Summary {
  // Original descriptions may be much longer than the 800-character edit limit.
  // Leave the existing before/after cards in charge rather than truncate evidence.
  if (before.length > 1600 || after.length > 800) return { kind: "long" };
  if (!parts)
    return {
      kind: "text",
      segments: [
        { kind: "removed", text: before },
        { kind: "added", text: after },
      ],
    };
  const a = tokenize(before, parts);
  const b = tokenize(after, parts);
  const stride = b.length + 1;
  const cells = (a.length + 1) * stride;
  if (cells > 100_000) return { kind: "long" };
  const lengths = new Uint16Array(cells);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      const index = i * stride + j;
      lengths[index] =
        a[i] === b[j]
          ? 1 + lengths[index + stride + 1]
          : Math.max(lengths[index + 1], lengths[index + stride]);
    }
  }
  const segments: Segment[] = [];
  function add(kind: Segment["kind"], text: string) {
    const prior = segments.at(-1);
    if (prior?.kind === kind) prior.text += text;
    else segments.push({ kind, text });
  }
  let i = 0,
    j = 0;
  while (i < a.length || j < b.length) {
    const index = i * stride + j;
    if (i < a.length && j < b.length && a[i] === b[j]) {
      add("same", a[i++]);
      j++;
    } else if (
      j === b.length ||
      (i < a.length && lengths[index + stride] >= lengths[index + 1])
    ) {
      add("removed", a[i++]);
    } else add("added", b[j++]);
  }
  return { kind: "text", segments };
}

export function isCurrentReview(
  context: ReviewContext,
  snapshot: ReviewSnapshot,
) {
  const { draft, item, target } = snapshot;
  if (
    !context.ready ||
    !target.scope ||
    context.scope !== target.scope ||
    !Number.isSafeInteger(target.revision) ||
    target.revision < 1 ||
    context.revision !== target.revision ||
    !draft.productIds.length ||
    draft.productIds.length > 20 ||
    new Set(draft.productIds).size !== draft.productIds.length ||
    !draft.productIds.includes(item.id) ||
    !Number.isSafeInteger(item.priceCents) ||
    item.priceCents < 1 ||
    draft.prices[item.id] !== item.priceCents
  )
    return false;
  if (target.tactic === "social")
    return Number.isSafeInteger(snapshot.version) && snapshot.version > 0;
  return ["intro", "scan", "use", "search", "order"].includes(target.tactic);
}

export function reviewChanges(
  context: ReviewContext,
  snapshot: ReviewSnapshot,
  edit: { before: string; after: string },
): Summary | null {
  if (!isCurrentReview(context, snapshot) || edit.before === edit.after)
    return null;
  if (snapshot.target.tactic === "order") {
    const prior = edit.before.split(" → ");
    const current = edit.after.split(" → ");
    const from = prior.indexOf("products");
    const to = current.indexOf("products");
    if (from < 1 || to !== from - 1) return null;
    const expected = [...prior];
    [expected[from], expected[to]] = [expected[to], expected[from]];
    if (expected.join(" → ") !== edit.after) return null;
    return { kind: "move", from: from + 1, to: to + 1 };
  }
  return compareText(edit.before, edit.after);
}
