import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewChanges } from "../src/components/store-builder/review-changes.ts";

const ctx = { ready: true, scope: "test:merchant", revision: 6 };
function fixture() {
  return {
    target: { scope: ctx.scope, revision: ctx.revision, tactic: "scan" },
    draft: { productIds: ["a", "b"], prices: { a: 1299, b: 2199 } },
    item: { id: "b", priceCents: 2199 },
    version: 0,
  };
}
const edit = { before: "A soft brush", after: "A small brush" };

for (const [name, before, after] of [
  ["added copy", "", "A soft brush."],
  ["replacement", edit.before, edit.after],
  ["repeated words", "Brush, brush and soap.", "Brush and soap."],
  [
    "two separate edits",
    "One brush. A plain stand.",
    "Two brushes. A simple stand.",
  ],
  ["composed emoji", "Small 🧑🏿‍🍳 pan", "Small 👨‍👩‍👧 pan"],
  ["Malayalam text", "പുതിയ സോപ്പ് പാത്രം", "നീല സോപ്പ് പാത്രം"],
  ["mixed RTL", "فرشاة مطبخ", "فرشاة مطبخ ناعمة"],
  ["whitespace and punctuation", "Brush,  soft", "Brush — soft!"],
]) {
  test(
    name +
      " reconstructs both exact originals without exposing the private context",
    () => {
      const result = reviewChanges(ctx, fixture(), { before, after });
      assert.equal(result.kind, "text");
      const visible = (exclude) =>
        result.segments
          .filter((x) => x.kind !== exclude)
          .map((x) => x.text)
          .join("");
      assert.equal(visible("added"), before);
      assert.equal(visible("removed"), after);
      assert.ok(result.segments.some((x) => x.kind !== "same"));
      assert.doesNotMatch(JSON.stringify(result), /merchant|priceCents|2199/);
    },
  );
}
test("An unchanged phrase stays outside both highlighted tokens", () => {
  assert.deepEqual(reviewChanges(ctx, fixture(), edit).segments, [
    { kind: "same", text: "A " },
    { kind: "removed", text: "soft" },
    { kind: "added", text: "small" },
    { kind: "same", text: " brush" },
  ]);
});
test("Overlong originals and dense token streams use the full comparison cards instead", () => {
  for (const before of ["a".repeat(1601), "a ".repeat(400)]) {
    assert.deepEqual(
      reviewChanges(ctx, fixture(), { before, after: "b ".repeat(300) }),
      { kind: "long" },
    );
  }
});
test("A move names the original and updated positions and rejects unrelated reordering", () => {
  const s = fixture();
  s.target.tactic = "order";
  const before = "hero → story → products";
  assert.deepEqual(
    reviewChanges(ctx, s, { before, after: "hero → products → story" }),
    { kind: "move", from: 3, to: 2 },
  );
  assert.equal(
    reviewChanges(ctx, s, { before, after: "products → hero → story" }),
    null,
  );
  assert.equal(
    reviewChanges(ctx, s, { before, after: "banner → products → story" }),
    null,
  );
});
test("No summary for a stale or unready context", () => {
  for (const patch of [
    { scope: "test:other" },
    { ready: false },
    { revision: 7 },
  ]) {
    assert.equal(reviewChanges({ ...ctx, ...patch }, fixture(), edit), null);
  }
});
test("No summary for a non-selected item, invalid selection or changed retail", () => {
  for (const changes of [
    { productIds: ["a"] },
    { productIds: ["b", "b"] },
    { prices: { b: 100 } },
  ]) {
    const s = fixture();
    Object.assign(s.draft, changes);
    assert.equal(reviewChanges(ctx, s, edit), null);
  }
});
test("A caption requires a saved calendar and a real change", () => {
  const s = fixture();
  s.target.tactic = "social";
  assert.equal(reviewChanges(ctx, s, edit), null);
  s.version = 5;
  assert.equal(reviewChanges(ctx, s, edit).kind, "text");
  assert.equal(
    reviewChanges(ctx, s, { before: "No change", after: "No change" }),
    null,
  );
});
