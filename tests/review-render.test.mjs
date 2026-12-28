import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as changes from "../src/components/store-builder/review-changes.ts";

// The private customer's installed dependencies supply the real React renderer.
// CSS Modules class names use a stand-in. This is not a browser or visual test.
const localRequire = createRequire(import.meta.url);
const ts = localRequire("typescript");
const React = localRequire("react");
const { renderToStaticMarkup } = localRequire("react-dom/server");
const component = new URL(
  "../src/components/store-builder/ReviewChanges.tsx",
  import.meta.url,
);
const code = ts.transpileModule(readFileSync(component, "utf8"), {
  fileName: "ReviewChanges.tsx",
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const exports = {};
const imports = {
  "react/jsx-runtime": localRequire("react/jsx-runtime"),
  "./review-changes": changes,
  "./ReviewChanges.module.css": {
    default: {
      panel: "panel",
      move: "move",
      sr: "sr",
      legend: "legend",
      text: "text",
    },
  },
};
Function(
  "require",
  "exports",
  code,
)((key) => {
  if (!Object.hasOwn(imports, key)) throw Error("Unexpected dependency " + key);
  return imports[key];
}, exports);
const context = { scope: "sample:private", revision: 10, ready: true };
const snapshot = {
  draft: { productIds: ["sample-product"], prices: { "sample-product": 1299 } },
  target: { scope: context.scope, revision: context.revision, tactic: "scan" },
  item: { id: "sample-product", priceCents: 1299 },
  version: 0,
};
const edit = { before: "Soft brush", after: "Hard brush" };
const render = (props = {}) =>
  renderToStaticMarkup(
    React.createElement(exports.ReviewChanges, {
      context,
      snapshot,
      edit,
      ...props,
    }),
  );
test("Review opens as a collapsed details panel with semantic additions and removals", () => {
  const html = render();
  assert.match(
    html,
    /<details class="panel"><summary>What changed\?<\/summary>/,
  );
  assert.match(html, /Soft<\/del>/);
  assert.match(html, /Hard<\/ins>/);
  assert.doesNotMatch(
    html,
    /sample-product|sample:private|1299|<button|<form|<a /,
  );
});
test("Markup-like historical content renders as escaped text and stale context renders nothing", () => {
  const html = render({ edit: { before: "<i>Old</i>", after: "Current" } });
  assert.doesNotMatch(html, /<i>/);
  assert.match(html, /&lt;i&gt;/);
  assert.equal(render({ context: { ...context, ready: false } }), "");
});
test("Layout moves announce both positions without generic text highlights", () => {
  const html = render({
    snapshot: { ...snapshot, target: { ...snapshot.target, tactic: "order" } },
    edit: {
      before: "hero → story → products",
      after: "hero → products → story",
    },
  });
  assert.match(html, /position 3 to 2/);
  assert.doesNotMatch(html, /<details/);
});

// M7. Render a comparison using real React and exercise each button separately.
const choiceFile = new URL(
  "../src/components/store-builder/WordingChoice.tsx",
  import.meta.url,
);
const choiceExports = {};
const choiceCode = ts.transpileModule(readFileSync(choiceFile, "utf8"), {
  fileName: "WordingChoice.tsx",
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
Function(
  "require",
  "exports",
  choiceCode,
)((key) => {
  if (key === "react/jsx-runtime") return imports[key];
  if (key === "./WordingChoice.module.css")
    return {
      default: { choice: "choice", versions: "versions", buttons: "buttons" },
    };
  throw Error("Unexpected comparison dependency " + key);
}, choiceExports);
const { WordingChoice } = choiceExports;
test("The two versions render safely as text without links, forms or automatic selection", () => {
  const html = renderToStaticMarkup(
    React.createElement(WordingChoice, {
      current: "<img src='example'>",
      suggestion: "<a>New wording</a>",
      onChoose: () => assert.fail("Unexpected action"),
    }),
  );
  assert.match(html, /&lt;img/);
  assert.match(html, /&lt;a&gt;New wording/);
  assert.equal(html.match(/<button type="button"/g)?.length, 2);
  assert.doesNotMatch(html, /<form|<a[ >]|<img |<input/);
});
test("Each button sends exactly one unambiguous choice, with no action on render", () => {
  const events = [];
  const buttons = new Map();
  function walk(node) {
    if (!React.isValidElement(node)) return;
    if (node.type === "button")
      buttons.set(node.props.children, node.props.onClick);
    React.Children.forEach(node.props.children, walk);
  }
  walk(
    WordingChoice({
      current: "Original",
      suggestion: "Alternative",
      onChoose: (value) => events.push(value),
    }),
  );
  assert.deepEqual(events, []);
  buttons.get("Keep current wording")();
  assert.deepEqual(events, [false]);
  buttons.get("Use suggestion")();
  assert.deepEqual(events, [false, true]);
});

// M18. Exercise the real omission panel and ensure private wording is text.
import { loadSentenceReview } from "./review-dialog.mjs";
const { SentenceReview, possibleWarning } = loadSentenceReview(localRequire);
const reviewHtml = (props) =>
  renderToStaticMarkup(React.createElement(SentenceReview, props));
test("Visible warning cues appear before the collapsed list, with all omitted text intact", () => {
  const rows = [
    "Original line.",
    "Colour may vary.",
    "Keep away from heat.",
    "Other note.",
  ];
  const html = reviewHtml({
    rows,
    selected: [0],
    onKeep: () => assert.fail("No automatic selection"),
  });
  assert.match(html, /<mark>Keep away from heat\.<\/mark>/);
  assert.ok(html.indexOf("<mark>") < html.indexOf("<details>"));
  assert.match(html, /Other omitted sentences \(2\)/);
  assert.match(html, /Colour may vary\./);
  assert.match(html, /Other note\./);
  assert.doesNotMatch(html, /Original line/);
  assert.equal(html.match(/type="button"/g)?.length, 3);
});
test("Revised choices identify added and newly removed rows even with repeated text", () => {
  const html = reviewHtml({
    rows: ["Same.", "Different.", "Same."],
    selected: [1, 2],
    previous: [0, 1],
  });
  assert.match(html, /Sentence 1 · Newly omitted/);
  assert.match(html, /<ins data-added-index="2">Same\.<\/ins>/);
  assert.doesNotMatch(html, /Different\.|<button/);
});
test("Markup inside an omitted warning stays inert and unrecognized language stays visible", () => {
  const html = reviewHtml({
    rows: [
      "Intro.",
      "Warning: <img src=x> & <script>text</script>.",
      "മലയാളം 🧽.",
    ],
    selected: [0],
  });
  assert.match(html, /&lt;img src=x&gt; &amp; &lt;script&gt;/);
  assert.match(html, /മലയാളം 🧽/);
  assert.match(html, /Keyword hints can miss/);
  assert.doesNotMatch(html, /<img|<script|<button|<form/);
});
test("Warning hints recognize common English forms without matching unrelated word fragments", () => {
  for (const text of [
    "CAUTION!",
    "Do not use on wood.",
    "Don’t soak.",
    "Care instructions.",
    "Hand-wash separately.",
    "Adult supervision required.",
    "Keep out of reach.",
  ])
    assert.equal(possibleWarning(text), true, text);
  for (const text of [
    "Avoidance.",
    "Handy washer.",
    "Dangerously.",
    "Unavoidable.",
    "Warm water.",
  ])
    assert.equal(possibleWarning(text), false, text);
});
test("The review is empty for an unchanged full selection", () => {
  assert.equal(
    reviewHtml({
      rows: ["First.", "Second."],
      selected: [0, 1],
      previous: [1, 0],
    }),
    "",
  );
});

// M19. Requirement controls use React text nodes and no implicit submission.
const { RequiredWording } = loadSentenceReview(localRequire);
test("Required wording stays escaped, selectable and separate from approval", () => {
  const row = "Warning <em>sample</em> & care.";
  const html = renderToStaticMarkup(
    React.createElement(RequiredWording, {
      rows: [row],
      required: [row],
      missing: [row],
      onChange: () => assert.fail("Unexpected change"),
      onRestore: () => assert.fail("Unexpected restoration"),
    }),
  );
  assert.match(html, /&lt;em&gt;sample&lt;\/em&gt; &amp; care/);
  assert.match(html, /type="checkbox"/);
  assert.match(html, /type="button"/);
  assert.doesNotMatch(html, /<em>|<form|type="submit"/);
});
test("When selected wording is present, no restoration action is offered", () => {
  const row = "Keep upright.";
  const html = renderToStaticMarkup(
    React.createElement(RequiredWording, {
      rows: [row],
      required: [row],
      missing: [],
      onChange: () => {},
    }),
  );
  assert.match(html, /All selected sentences are present/);
  assert.doesNotMatch(html, /Restore required wording/);
});

// M20. React must preserve the original order and escape all contextual copy.
import { requiredLocations } from "../src/components/store-builder/review-alternative.ts";
function placementHTML(text, required) {
  const matches = requiredLocations(required, text);
  return renderToStaticMarkup(
    React.createElement(RequiredWording, {
      rows: required,
      required,
      missing: [],
      onChange: () => {},
      placement: {
        text,
        matches,
        current: 0,
        onLocate: () => assert.fail("Unexpected navigation"),
      },
    }),
  );
}
test("Contextual placement markup preserves every space, line break and unselected word", () => {
  const text = "  Intro 🧽.  Keep dry.\nOther words. Keep dry.  ";
  const html = placementHTML(text, ["Keep dry."]);
  const preview = html.match(/data-placement="text">([\s\S]*?)<\/p>/)[1];
  assert.equal(preview.replace(/<[^>]+>/g, ""), text);
  assert.equal(preview.match(/<mark /g).length, 2);
  assert.match(html, /Match 1 of 2 · Sentence 2/);
  assert.match(html, /Select next match/);
});
test("Contextual markup-like text is escaped rather than executed", () => {
  const html = placementHTML("<img src=x> & <script>bad</script>. Keep dry.", [
    "Keep dry.",
  ]);
  assert.doesNotMatch(html, /<img |<script>/);
  assert.match(html, /&lt;img src=x&gt; &amp; &lt;script&gt;bad/);
  assert.match(html, /Select in editor/);
});

// M21. Verify the rendered output mirrors the candidate exactly.
for (const position of ["start", "end"]) {
  test(
    "Restore preview highlights just the inserted wording at the " + position,
    () => {
      const inserted = "Keep dry.";
      const original = "A brush 🧽.";
      const text =
        position === "start"
          ? inserted + " " + original
          : original + " " + inserted;
      const html = renderToStaticMarkup(
        React.createElement(RequiredWording, {
          rows: [inserted],
          required: [inserted],
          missing: [inserted],
          onChange: () => {},
          onRestore: () => assert.fail("Unexpected editor change"),
          restoration: {
            position,
            text,
            inserted,
            limit: 160,
            canSwitch: true,
            onPosition: () => assert.fail("Unexpected preview change"),
          },
        }),
      );
      const preview = html.match(
        /data-placement="restoration">([\s\S]*?)<\/p>/,
      )[1];
      assert.equal(preview.replace(/<[^>]+>/g, ""), text);
      assert.match(preview, /<ins>Keep dry\.<\/ins>/);
      assert.equal(html.match(/aria-pressed="true"/g).length, 1);
      assert.ok(html.includes(text.length + " / 160"));
    },
  );
}

// M23. Render the real required-sentence comparison with synthetic copy.
function comparedWording(checks) {
  return renderToStaticMarkup(
    React.createElement(WordingChoice, {
      current: "My text.",
      suggestion: "New text.",
      checks,
      onChoose: () => assert.fail("Unexpected acceptance on render"),
    }),
  );
}
test("Each exact sentence has an unambiguous label before the two comparison actions", () => {
  const html = comparedWording([
    { sentence: "One.", current: true, suggested: true },
    { sentence: "Two.", current: true, suggested: false },
    { sentence: "Three.", current: false, suggested: true },
    { sentence: "Four.", current: false, suggested: false },
  ]);
  assert.match(html, /The suggestion is missing 2 required sentences/);
  assert.match(html, /In both versions.*One\./);
  assert.match(html, /Only in your current wording.*Two\./);
  assert.match(html, /Only in the suggestion.*Three\./);
  assert.match(html, /Missing from both versions.*Four\./);
  assert.match(html, /Missing required wording pauses approval/);
  assert.equal(html.match(/<li>/g).length, 4);
  assert.equal(html.match(/<button type="button"/g).length, 2);
  assert.ok(html.indexOf("Four.") < html.indexOf("Keep current wording"));
});
test("The comparison renders selected markup-like text safely and announces one missing sentence", () => {
  const html = comparedWording([
    {
      sentence: "<script>ignored</script> & Keep dry.",
      current: true,
      suggested: false,
    },
  ]);
  assert.match(
    html,
    /role="status">The suggestion is missing one required sentence/,
  );
  assert.match(html, /&lt;script&gt;ignored&lt;\/script&gt; &amp; Keep dry\./);
  assert.doesNotMatch(html, /<script>|<form|<input/);
});
test("No extra panel for no requirements, and an explicit match for retained wording", () => {
  assert.doesNotMatch(
    comparedWording([]),
    /Required wording comparison|pauses approval/,
  );
  const html = comparedWording([
    { sentence: "Keep dry.", current: true, suggested: true },
  ]);
  assert.match(html, /The suggestion includes all required wording/);
  assert.doesNotMatch(html, /pauses approval/);
});

// M24. Visible preview must be identical to the accepted text, with one
// highlight limited to the inserted sentences.
function combinedMarkup(position, canSwitch, inserted = "Keep dry.") {
  const suggestion = "A brush 🧽.";
  const text =
    position === "start"
      ? inserted + " " + suggestion
      : suggestion + " " + inserted;
  const unexpected = () => assert.fail("Unexpected action during rendering");
  const html = renderToStaticMarkup(
    React.createElement(WordingChoice, {
      current: "Current text.",
      suggestion,
      combined: {
        text,
        position,
        inserted,
        canSwitch,
        limit: 160,
        onApply: unexpected,
        onPosition: unexpected,
      },
      checks: [{ sentence: inserted, current: false, suggested: false }],
      onChoose: unexpected,
    }),
  );
  return { html, text };
}
for (const position of ["start", "end"]) {
  test(
    "Combined AI preview highlights exactly the added text at the " + position,
    () => {
      const { html, text } = combinedMarkup(position, true);
      const preview = html.match(/data-combined="preview">([\s\S]*?)<\/p>/)[1];
      assert.equal(preview.replace(/<[^>]+>/g, ""), text);
      assert.match(preview, /<ins>Keep dry\.<\/ins>/);
      assert.equal(html.match(/aria-pressed="true"/g).length, 1);
      assert.match(html, /Use suggestion with required wording/);
      assert.ok(html.includes(text.length + " / 160"));
      assert.equal(html.match(/<button type="button"/g).length, 5);
    },
  );
}
test("One valid combined position omits switching controls and renders markup as plain text", () => {
  const { html } = combinedMarkup("start", false, "<script>Bad</script>.");
  assert.doesNotMatch(html, /<script>|aria-pressed|<form/);
  assert.match(html, /<ins>&lt;script&gt;Bad&lt;\/script&gt;\.<\/ins>/);
  assert.equal(html.match(/<button type="button"/g).length, 3);
});

// M25. Announce a length problem without exposing an invalid choice.
test("An over-limit AI combination reports its count and leaves just the two original choices", () => {
  const html = renderToStaticMarkup(
    React.createElement(WordingChoice, {
      current: "Current text.",
      suggestion: "Suggestion.",
      checks: [{ sentence: "Keep dry.", current: true, suggested: false }],
      lengthWarning: "With missing wording · 21 / 20 · 1 over.",
      onChoose: () => assert.fail("Automatic choice"),
    }),
  );
  assert.match(
    html,
    /role="status"[^>]*data-length-warning="suggestion"[^>]*>With missing wording · 21 \/ 20 · 1 over/,
  );
  assert.doesNotMatch(
    html,
    /No new version|Use suggestion with required wording/,
  );
  assert.equal(html.match(/<button type="button"/g).length, 2);
});
test("The editor announces fit guidance without inserting text or exposing a restoration button", () => {
  const html = renderToStaticMarkup(
    React.createElement(RequiredWording, {
      rows: ["Keep dry."],
      required: ["Keep dry."],
      missing: ["Keep dry."],
      lengthWarning: "With missing wording · 21 / 20 · 1 over.",
      onChange: () => assert.fail("Automatic change"),
    }),
  );
  assert.match(
    html,
    /role="status"[^>]*data-length-warning="editor"[^>]*>With missing wording · 21 \/ 20 · 1 over/,
  );
  assert.match(html, /Approval paused/);
  assert.doesNotMatch(html, /Restore required wording|<ins>/);
});

test("Shorter AI comparison separates omitted text from inserted wording and has an explicit shorter choice", () => {
  const html = renderToStaticMarkup(
    React.createElement(WordingChoice, {
      current: "Current text.",
      suggestion: "A brush. <em>Small.</em>",
      lengthWarning: "Combined wording is too long.",
      combined: {
        text: "A brush. Keep dry.",
        position: "end",
        inserted: "Keep dry.",
        omitted: " <em>Small.</em>",
        limit: 19,
        canSwitch: false,
        onPosition: () => {},
        onApply: () => assert.fail("Unexpected apply"),
      },
      onChoose: () => assert.fail("Unexpected accept"),
    }),
  );
  assert.match(html, /Combined wording is too long/);
  assert.match(html, /Left out of this shorter version/);
  assert.match(html, /<del> &lt;em&gt;Small\.&lt;\/em&gt;<\/del>/);
  assert.match(html, /<ins>Keep dry\.<\/ins>/);
  assert.match(html, /Use shorter suggestion with required wording/);
  assert.match(html, />Use suggestion<\/button>/);
  assert.doesNotMatch(html, /<em>Small/);
});
test("The care warning explains why no shortened option is offered", () => {
  const html = renderToStaticMarkup(
    React.createElement(WordingChoice, {
      current: "My text.",
      suggestion: "Brush. Keep away from heat.",
      lengthWarning: "Too long.",
      warningInEnding: true,
      onChoose: () => {},
    }),
  );
  assert.match(html, /could leave out a warning or care instruction/);
  assert.doesNotMatch(html, /Use shorter suggestion/);
  assert.equal(html.match(/<button type="button"/g).length, 2);
});

function reviewedChoiceHTML(omissionReviewed, omitted = " Slightly rounded.") {
  const unexpected = () => assert.fail("Unexpected event during render");
  return renderToStaticMarkup(
    React.createElement(WordingChoice, {
      current: "My brush.",
      suggestion: "A brush." + omitted,
      combined: {
        text: "A brush. Keep dry.",
        inserted: "Keep dry.",
        omitted,
        position: "end",
        limit: 30,
        canSwitch: false,
        omissionReviewed,
        onReviewOmission: unexpected,
        onApply: unexpected,
        onPosition: unexpected,
      },
      onChoose: unexpected,
    }),
  );
}
test("The shortened version starts disabled with a labelled omission checkbox and two unrestricted original choices", () => {
  const html = reviewedChoiceHTML(false);
  assert.match(
    html,
    /<label[^>]*><input type="checkbox"[^>]*\/><span>I reviewed the text left out of this version\.<\/span><\/label>/,
  );
  assert.match(
    html,
    /<button type="button" disabled="">Use shorter suggestion/,
  );
  assert.equal(html.match(/disabled=""/g).length, 1);
  assert.doesNotMatch(html, /checked=""/);
});
test("Acknowledging the displayed omission enables the shorter action without adding a save action", () => {
  const html = reviewedChoiceHTML(true);
  assert.match(html, /type="checkbox" checked=""/);
  assert.doesNotMatch(html, /disabled=""|>Save |<form/);
  assert.equal(html.match(/<button /g).length, 3);
});
test("A complete AI proposal with restored sentences has no extra checkbox", () => {
  const html = reviewedChoiceHTML(false, "");
  assert.doesNotMatch(
    html,
    /checkbox|disabled=""|Left out of this shorter version/,
  );
  assert.match(html, />Use suggestion with required wording</);
});
test("A highlighted warning is escaped and rendered in its original direction without a shorter action", () => {
  const html = renderToStaticMarkup(
    React.createElement(WordingChoice, {
      current: "My text.",
      suggestion: "A brush.",
      warningInEnding: true,
      flaggedEnding: " تحذير <script>test</script>.",
      lengthWarning: "Too long.",
      onChoose: () => {},
    }),
  );
  assert.match(
    html,
    /dir="auto" data-combined="flagged"><mark> تحذير &lt;script&gt;test&lt;\/script&gt;\.<\/mark>/,
  );
  assert.doesNotMatch(html, /<script>|Use shorter suggestion|checkbox/);
});
test("Detection tolerates invisible separators, decomposed accents, warning symbols and traditional characters", () => {
  for (const text of [
    "War\u200bning.",
    "Precaucio\u0301n.",
    "⚠️ Read first.",
    "Atención al usarlo.",
    "☠ Poison.",
    "請勿入水。",
    "لا تستخدم بالقرب من النار.",
  ])
    assert.equal(possibleWarning(text), true, text);
});
test("Ordinary multilingual wording and coincidental fragments do not trigger the sampled warning cues", () => {
  for (const text of [
    "Color azul.",
    "Handy washing brush.",
    "Ge fahren.",
    "Una casa pequeña.",
    "Attentionné.",
    "സോപ്പ് പാത്രം.",
    "柔らかいブラシ。",
  ])
    assert.equal(possibleWarning(text), false, text);
});
test("Manual sentence review highlights multilingual omissions with the same matcher", () => {
  const html = reviewHtml({
    rows: ["Soft brush.", "Nicht verwenden.", "警告。"],
    selected: [0],
  });
  assert.match(html, /<mark>Nicht verwenden\.<\/mark>/);
  assert.match(html, /<mark>警告。<\/mark>/);
  assert.match(html, /Keyword hints can miss/);
});

function renderFullChoice(suggestion, previousOmission) {
  return renderToStaticMarkup(
    React.createElement(WordingChoice, {
      current: "My wording.",
      suggestion,
      previousOmission,
      onChoose: () => assert.fail("Unexpected mutation"),
    }),
  );
}
test("A reopened comparison marks the omitted occurrence only, even when a phrase repeats", () => {
  const html = renderFullChoice("One. Two. Two.", " Two.");
  assert.match(
    html,
    /data-full-suggestion="review">One\. Two\.<mark> Two\.<\/mark>/,
  );
  assert.match(html, /Keep shorter wording/);
  assert.match(html, /Use full suggestion/);
  assert.equal(html.match(/<button /g).length, 2);
  assert.doesNotMatch(html, /checkbox|<form|>Save/);
});
test("The recovered ending is escaped and retains bidirectional wording and spaces", () => {
  const html = renderFullChoice(
    "A brush.  مرحبا <img src=x>.",
    "  مرحبا <img src=x>.",
  );
  assert.match(html, /dir="auto" data-full-suggestion="review"/);
  assert.match(html, /<mark>  مرحبا &lt;img src=x&gt;\.<\/mark>/);
  assert.doesNotMatch(html, /<img /);
});
test("The comparison never highlights a claimed omission that does not match the exact ending", () => {
  const html = renderFullChoice("First. Second.", "First.");
  assert.doesNotMatch(html, /<mark>|data-full-suggestion|Use full suggestion/);
  assert.match(html, /Keep current wording/);
});
