import assert from "node:assert/strict";
import { test } from "node:test";
import {
  alternativeFor,
  rememberWording,
  wordingStep,
} from "../src/components/store-builder/review-alternative.ts";

function fixture(tactic = "intro", slot = 0) {
  const context = { ready: true, scope: "sample:private", revision: 8 };
  const snapshot = {
    draft: { productIds: ["tray"], prices: { tray: 1500 } },
    target: { scope: context.scope, revision: 8, tactic, season: "Everyday" },
    item: { id: "tray", priceCents: 1500 },
    version: tactic === "social" ? 4 : 0,
    posts: ["homepage", "instagram", "instagram"].map((channel, i) => ({
      channel,
      date: "2026-12-2" + i,
    })),
  };
  const original = "My wording.";
  const pending = {
    snapshot,
    slot,
    original,
    suggestion: "A suggested version.",
  };
  const compare = (args = {}) =>
    alternativeFor(
      pending,
      context,
      args.snapshot ?? snapshot,
      args.slot ?? slot,
      args.text ?? original,
    );
  return { context, snapshot, pending, compare };
}
test("An option is bound to the exact review even after a same-version reload", () => {
  const { snapshot, pending, compare } = fixture();
  assert.equal(compare(), pending.suggestion);
  assert.equal(compare({ snapshot: structuredClone(snapshot) }), undefined);
});
test("Typing more text invalidates the pending comparison", () => {
  const { compare } = fixture();
  assert.equal(compare({ text: "My wording. Updated." }), undefined);
});
test("Whitespace-only differences do not ask for another choice", () => {
  const { compare, pending } = fixture();
  pending.suggestion = "  My wording.  ";
  assert.equal(compare(), undefined);
});
test("Only a current, editable merchant context may compare wording", () => {
  const { compare, context } = fixture();
  context.ready = false;
  assert.equal(compare(), undefined);
  context.ready = true;
  context.revision++;
  assert.equal(compare(), undefined);
  context.revision--;
  context.scope = "other:company";
  assert.equal(compare(), undefined);
});
test("A withdrawn selection, duplicate selection or changed price hides the alternative", () => {
  const { compare, snapshot } = fixture();
  snapshot.draft.productIds = ["other"];
  assert.equal(compare(), undefined);
  snapshot.draft.productIds = ["tray", "tray"];
  assert.equal(compare(), undefined);
  snapshot.draft.productIds = ["tray"];
  snapshot.draft.prices.tray++;
  assert.equal(compare(), undefined);
});
test("A campaign comparison cannot migrate to a different date on the same channel", () => {
  const { compare, pending } = fixture("social", 1);
  assert.equal(compare(), pending.suggestion);
  assert.equal(compare({ slot: 2 }), undefined);
});
test("Missing campaign versions, homepage entries and nonexistent posts are excluded", () => {
  for (const slot of [0, 3, -1, 1.5])
    assert.equal(fixture("social", slot).compare(), undefined);
  const { snapshot, compare } = fixture("social", 1);
  snapshot.version = 0;
  assert.equal(compare(), undefined);
});
test("An ordinary copy suggestion cannot move sections or cross into a post slot", () => {
  assert.equal(fixture("order").compare(), undefined);
  assert.equal(fixture("intro", 1).compare(), undefined);
  assert.equal(fixture("other").compare(), undefined);
});

// M8. A single unsaved AI replacement belongs to one precise review.
function recorded(tactic = "scan", slot = 0) {
  const { context, snapshot, pending } = fixture(tactic, slot);
  const history = rememberWording(pending, "Your edit");
  const step = (text = history.suggestion) =>
    wordingStep(history, context, snapshot, slot, text);
  return { context, snapshot, history, step };
}
test("Unsaved text and its original source label both round-trip exactly", () => {
  const { context, snapshot, pending } = fixture();
  pending.original = "  പാത്രങ്ങൾ 🧽\n صابون  ";
  const history = rememberWording(pending, "Your edit");
  const first = wordingStep(history, context, snapshot, 0, history.suggestion);
  assert.deepEqual(first, {
    action: "undo",
    text: pending.original,
    source: "Your edit",
  });
  assert.deepEqual(wordingStep(history, context, snapshot, 0, first.text), {
    action: "redo",
    text: pending.suggestion,
    source: "AI suggestion",
  });
});
test("Restoration is scoped to one object, company and editable revision", () => {
  const { context, snapshot, history, step } = recorded();
  assert.equal(
    wordingStep(
      history,
      context,
      structuredClone(snapshot),
      0,
      history.suggestion,
    ),
    undefined,
  );
  context.ready = false;
  assert.equal(step(), undefined);
  context.ready = true;
  context.scope = "another:company";
  assert.equal(step(), undefined);
  context.scope = snapshot.target.scope;
  context.revision++;
  assert.equal(step(), undefined);
});
test("An adjusted selection or price hides the previous wording", () => {
  const { snapshot, step } = recorded();
  snapshot.draft.productIds = [];
  assert.equal(step(), undefined);
  snapshot.draft.productIds = ["tray"];
  snapshot.draft.prices.tray++;
  assert.equal(step(), undefined);
});
test("An edited campaign date, channel, season or version invalidates restoration", () => {
  for (const mutate of [
    (s) => (s.posts[1].date = "2027-01-01"),
    (s) => (s.posts[1].channel = "other"),
    (s) => (s.target.season = "New Year"),
    (s) => s.version++,
  ]) {
    const { snapshot, step } = recorded("social", 1);
    assert.equal(step().action, "undo");
    mutate(snapshot);
    assert.equal(step(), undefined);
  }
});
test("A product change cannot inherit wording even when both products are selected", () => {
  const { snapshot, step } = recorded();
  snapshot.draft.productIds.push("new");
  snapshot.draft.prices.new = snapshot.item.priceCents;
  snapshot.item.id = "new";
  assert.equal(step(), undefined);
});
test("An unrelated text edit cannot step backward or forward", () => {
  const { step } = recorded();
  assert.equal(step("New unsaved wording."), undefined);
});

// M15. Verify exact boundary offsets independently of React.
import { fittingSentences } from "../src/components/store-builder/review-alternative.ts";
for (const prefix of [
  "Width 1.5 cm. Rinse well!",
  "نظيف؟",
  "清潔です。",
  "അടുക്കള 🧽.",
  "Keep “dry.”",
]) {
  test("A complete prefix ending at capacity stays exact for " + prefix, () => {
    const omitted = "  Additional care instructions must be reviewed.";
    assert.deepEqual(fittingSentences(prefix + omitted, prefix.length), {
      kept: prefix,
      omitted,
    });
  });
}
test("A paragraph break alone cannot turn an unfinished phrase into a sentence", () => {
  const value = "Unfinished phrase\nSome longer explanation that will not fit.";
  assert.equal(fittingSentences(value, 20), undefined);
});
test("No shortening is offered when all text fits or the local editor cap is exceeded", () => {
  assert.equal(fittingSentences("A short sentence.", 23), undefined);
  assert.equal(
    fittingSentences("A short sentence. " + "a".repeat(4000), 80),
    undefined,
  );
  assert.equal(fittingSentences("A short sentence.  ", 17), undefined);
});
test("Invalid capacities never produce a proposal", () => {
  for (const limit of [NaN, Infinity, -1, 0, 1.5])
    assert.equal(
      fittingSentences("Hi. A longer second sentence.", limit),
      undefined,
    );
});

// M16. Sentence choices are ordered indices of complete detected sentences.
import {
  sentenceOptions,
  chosenWording,
} from "../src/components/store-builder/review-alternative.ts";
test("Repeated sentences remain separate selectable rows", () => {
  const rows = sentenceOptions("Rinse well. Keep dry. Rinse well.", 15);
  assert.deepEqual(rows, ["Rinse well.", "Keep dry.", "Rinse well."]);
  assert.equal(chosenWording(rows, [2, 0]), "Rinse well. Rinse well.");
  assert.equal(chosenWording(rows, [2, 1]), "Keep dry. Rinse well.");
});
test("Invalid and duplicate sentence choices never produce wording", () => {
  for (const indices of [
    [],
    [-1],
    [0, 0],
    [1.1],
    [3],
    ["1"],
    [NaN],
    [Infinity],
  ]) {
    assert.equal(
      chosenWording(["First.", "Second.", "Third."], indices),
      undefined,
    );
  }
});
test("Incomplete input never loses an unfinished fragment in the sentence picker", () => {
  assert.equal(
    sentenceOptions("First. A longer unfinished phrase", 12),
    undefined,
  );
  assert.equal(
    sentenceOptions("A paragraph without punctuation\nSecond.", 13),
    undefined,
  );
});
test("More than twenty-four choices fall back to manual review without cutting off the list", () => {
  const text = Array.from(
    { length: 24 },
    (_, i) => "Sentence number " + i + ".",
  ).join(" ");
  assert.equal(sentenceOptions(text, 40).length, 24);
  assert.equal(sentenceOptions(text + " Last sentence.", 40), undefined);
});
test("Multilingual text and emoji stay intact in source order", () => {
  const rows = sentenceOptions("نظيف؟ അടുക്കള 🧽. 清潔です。", 14);
  assert.equal(rows.length, 3);
  assert.equal(chosenWording(rows, [2, 0]), "نظيف؟ 清潔です。");
});
import {
  missingSentences,
  savedSentenceOptions,
} from "../src/components/store-builder/review-alternative.ts";
test("A repeated detail is offered once and one exact occurrence fulfills it", () => {
  const rows = savedSentenceOptions("Rinse well. Let dry. Rinse well.");
  assert.deepEqual(rows, ["Rinse well.", "Let dry."]);
  assert.deepEqual(missingSentences(rows, "Updated description. Rinse well."), [
    "Let dry.",
  ]);
});
test("Required wording is language-independent and exact apart from surrounding whitespace", () => {
  const rows = savedSentenceOptions("نظيف؟ അടുക്കള 🧽. 清潔です。");
  assert.equal(rows.length, 3);
  assert.deepEqual(
    missingSentences(rows, "  نظيف؟  അടുക്കള 🧽.   清潔です。  "),
    [],
  );
  assert.deepEqual(missingSentences(rows, "نظيف؟ അടുക്കള. 清潔です。"), [
    "അടുക്കള 🧽.",
  ]);
});
test("Saved wording above the local bounds never produces an incomplete requirement list", () => {
  assert.deepEqual(savedSentenceOptions("X".repeat(4001)), []);
  assert.deepEqual(
    savedSentenceOptions(
      Array.from({ length: 25 }, (_, i) => "Sentence number " + i + ".").join(
        " ",
      ),
    ),
    [],
  );
});

// M20. Offsets stay in the original UTF-16 textarea coordinate system.
import { requiredLocations } from "../src/components/store-builder/review-alternative.ts";
test("Mixed scripts, surrounding spaces and emoji retain exact required sentence ranges", () => {
  const text = "  نظيف؟  അടുക്കള 🧽. 清潔です。  ";
  const matches = requiredLocations(
    ["清潔です。", "نظيف؟", "അടുക്കള 🧽."],
    text,
  );
  assert.deepEqual(
    matches.map(({ start, end }) => text.slice(start, end)),
    ["نظيف؟", "അടുക്കള 🧽.", "清潔です。"],
  );
  assert.deepEqual(
    matches.map(({ sentence }) => sentence),
    [1, 2, 3],
  );
});
test("A placement excludes partial, reworded and negated phrases", () => {
  const text = "Never keep dry. Keep dry! Keep dry. Keep dry for now.";
  const found = requiredLocations(["Keep dry."], text);
  assert.equal(found.length, 1);
  assert.equal(found[0].sentence, 3);
});
test("Empty selections and oversized input create no location controls", () => {
  assert.deepEqual(requiredLocations([], "Keep dry."), []);
  assert.deepEqual(
    requiredLocations(["Keep dry."], "Keep dry. " + "x".repeat(4000)),
    [],
  );
});

// M25. The length hint is informational and never proposes truncated copy.
import {
  assembleRequired,
  restorationLengthWarning,
} from "../src/components/store-builder/review-alternative.ts";
test("Start and end placements share one count for complete multiline, multilingual and repeated input", () => {
  const base = "  🧽 Soft brush.\n耐用。  ";
  const rows = ["Keep dry.", "Use indoors."];
  const inserted = rows.join(" ");
  const start = assembleRequired(base, rows, "start");
  const end = assembleRequired(base, rows, "end");
  assert.equal(start.text, inserted + " " + base.trim());
  assert.equal(end.text, base.trim() + " " + inserted);
  assert.equal(start.text.length, end.text.length);
  assert.equal(
    restorationLengthWarning(base, rows, start.text.length),
    undefined,
  );
  const warning = restorationLengthWarning(base, rows, start.text.length - 2);
  assert.ok(
    warning.includes(
      start.text.length + " / " + (start.text.length - 2) + " · 2 over.",
    ),
  );
  assert.ok(warning.includes(base.trim().length - 2 + " characters or fewer"));
});
test("Blank editor text reserves no joining space and exposes a required-only overflow", () => {
  assert.equal(assembleRequired("  ", ["Keep dry."], "end").text, "Keep dry.");
  assert.equal(restorationLengthWarning("", ["Keep dry."], 9), undefined);
  assert.match(
    restorationLengthWarning(" ", ["Keep dry."], 8),
    /9 \/ 8 · 1 over.*alone use 9 characters/,
  );
});
test("A limit allowing no other wording or exactly one character never produces a negative budget", () => {
  for (const limit of [9, 10]) {
    const warning = restorationLengthWarning("ABC", ["Keep dry."], limit);
    assert.match(warning, /no room for other text/);
    assert.doesNotMatch(warning, /-\d/);
  }
  assert.match(
    restorationLengthWarning("ABC", ["Keep dry."], 11),
    /1 character or fewer/,
  );
});
test("Missing limits and empty requirement lists produce no advice", () => {
  for (const invalid of [0, -1, 1.3, NaN, Infinity])
    assert.equal(
      restorationLengthWarning("Long.", ["Keep dry."], invalid),
      undefined,
    );
  assert.equal(restorationLengthWarning("Long.", [], 2), undefined);
});
test("Exhaustive short-text count check across both positions and 32 field limits", () => {
  for (const text of ["", "X", " 🐙 ", "One.  Two."]) {
    for (const missing of [
      ["Dry."],
      ["Dry.", "Wash."],
      ["乾燥。", "Keep dry."],
    ]) {
      const expected = [text.trim(), missing.join(" ")]
        .filter(Boolean)
        .join(" ").length;
      for (const position of ["start", "end"])
        assert.equal(
          assembleRequired(text, missing, position).text.length,
          expected,
        );
      for (let limit = 1; limit <= 32; limit++) {
        const message = restorationLengthWarning(text, missing, limit);
        if (expected <= limit) assert.equal(message, undefined);
        else
          assert.ok(
            message.includes(
              expected + " / " + limit + " · " + (expected - limit) + " over.",
            ),
          );
      }
    }
  }
});

import { openingForRequirements } from "../src/components/store-builder/review-alternative.ts";
test("The shorter AI fallback preserves exact Unicode and whitespace in both parts", () => {
  const kept = "A 🧽 brush.  Gentle use.";
  const omitted = "  Two sizes. Use daily.";
  const missing = ["Use indoors.", "Keep upright."];
  const limit = kept.length + 1 + missing.join(" ").length;
  assert.deepEqual(openingForRequirements(kept + omitted, missing, limit), {
    kept,
    omitted,
  });
});
test("No shortened preview for an already fitting combination, single long sentence or absent requirements", () => {
  assert.equal(
    openingForRequirements("One. Two.", ["Keep dry."], 19),
    undefined,
  );
  assert.equal(
    openingForRequirements("A long single sentence.", ["Keep dry."], 24),
    undefined,
  );
  assert.equal(openingForRequirements("One. Two.", [], 9), undefined);
  assert.equal(openingForRequirements("One. Two.", ["Two."], 9), undefined);
});
test("The shorter AI fallback does not split incomplete text or discard a selected sentence", () => {
  assert.equal(openingForRequirements("A. Two", ["Keep dry."], 12), undefined);
  assert.equal(
    openingForRequirements("One. Two.", ["Keep dry.", "Two."], 14),
    undefined,
  );
  assert.equal(
    openingForRequirements("  One. Two.", ["Keep dry."], 14),
    undefined,
  );
});

test("An empty accepted suggestion without a clear marker is never an undo action", () => {
  const { pending, context, snapshot } = fixture();
  pending.suggestion = "";
  const empty = rememberWording(pending, "Your edit");
  assert.equal(wordingStep(empty, context, snapshot, 0, ""), undefined);
  const cleared = { ...empty, inputKind: "clear" };
  assert.deepEqual(wordingStep(cleared, context, snapshot, 0, ""), {
    action: "undo",
    text: pending.original,
    source: "Your edit",
  });
  assert.equal(
    wordingStep(cleared, context, snapshot, 0, pending.original),
    undefined,
  );
  assert.equal(
    wordingStep(cleared, context, snapshot, 0, "Another."),
    undefined,
  );
  assert.equal(
    wordingStep(
      { ...cleared, original: "X".repeat(4001) },
      context,
      snapshot,
      0,
      "",
    ),
    undefined,
  );
});
test("A clear action cannot migrate to another selection, price or same-version snapshot", () => {
  const { pending, context, snapshot } = fixture();
  const history = {
    ...rememberWording({ ...pending, suggestion: "" }, "Your edit"),
    inputKind: "clear",
  };
  assert.equal(
    wordingStep(history, context, structuredClone(snapshot), 0, ""),
    undefined,
  );
  snapshot.draft.prices.tray++;
  assert.equal(wordingStep(history, context, snapshot, 0, ""), undefined);
  snapshot.draft.prices.tray--;
  snapshot.draft.productIds = [];
  assert.equal(wordingStep(history, context, snapshot, 0, ""), undefined);
});

test("A paste undo requires the exact snapshot, value, selected product and price", () => {
  const { context, snapshot, pending } = fixture();
  const history = { ...rememberWording(pending, "Your edit"), inputKind: "paste" };
  const step = (s = snapshot, value = history.suggestion) =>
    wordingStep(history, context, s, 0, value);
  assert.equal(step().text, pending.original);
  assert.equal(step(snapshot, pending.original), undefined);
  assert.equal(step(structuredClone(snapshot)), undefined);
  snapshot.draft.prices.tray++;
  assert.equal(step(), undefined);
  snapshot.draft.prices.tray--;
  snapshot.draft.productIds = [];
  assert.equal(step(), undefined);
});
test("Paste undo stays bounded and cannot act on another calendar date or homepage slot", () => {
  const { context, snapshot, pending } = fixture("social", 1);
  const history = { ...rememberWording(pending, "Your edit"), inputKind: "paste" };
  const step = (value, slot = 1) =>
    wordingStep(
      { ...history, suggestion: value },
      context,
      snapshot,
      slot,
      value,
    );
  assert.equal(step("X".repeat(4000)).text, pending.original);
  assert.equal(step("X".repeat(4001)), undefined);
  assert.equal(step(""), undefined);
  assert.equal(step("One.", 0), undefined);
  assert.equal(step("One.", 2), undefined);
  snapshot.posts[1].date = "2026-12-30";
  assert.equal(step("One."), undefined);
});
