import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  themes,
  defaults,
  restyle,
  readDesign,
  ink,
} from "../src/lib/store-design.ts";
import { readDraft } from "../src/lib/store-builder.ts";
import { readHostedStore } from "../src/lib/hosted-store.ts";
const item = {
  index: 1,
  title: "Dish soap dispenser",
  description: "Press the tray",
  category: "Kitchen utensils",
  priceCents: 2599,
  available: true,
};
const store = {
  name: "Zayad",
  headline: "Home essentials",
  country: "GB",
  theme: "sea",
  email: "test@example.invalid",
  returns: "Contact us",
  products: [item],
  checkoutEnabled: false,
};
const styles = readFileSync(
  "src/components/store-builder/StoreCanvas.module.css",
  "utf8",
);
test("50 theme signatures and ten implemented compositions", () => {
  assert.equal(themes.length, 50);
  assert.equal(new Set(themes.map((t) => t.id)).size, 50);
  assert.equal(new Set(themes.map((t) => t.layout)).size, 10);
  assert.equal(
    new Set(
      themes.map((t) =>
        [t.layout, t.art, t.font, t.frame, t.columns].join("/"),
      ),
    ).size,
    50,
  );
  for (const t of themes) {
    if (t.layout !== "split")
      assert.match(styles, new RegExp("data-layout=[\"']?" + t.layout));
    const d = defaults(t);
    assert.deepEqual(readDesign(d), d);
    assert.deepEqual(readDraft({ design: d }).design, d);
    assert.deepEqual(readHostedStore({ ...store, design: d }).design, d);
    assert.equal(
      readHostedStore({ ...store, design: d, checkoutEnabled: true }),
      null,
    );
  }
});
test("restyling keeps merchant copy and switches the design only", () => {
  const d = {
    ...defaults(themes[0]),
    mark: "ZS",
    intro: "For your kitchen",
    showCategories: false,
  };
  const next = restyle(themes[5], d);
  assert.equal(next.accent, themes[5].accent);
  assert.equal(next.mark, "ZS");
  assert.equal(next.intro, d.intro);
  assert.equal(next.showCategories, false);
  assert.equal(ink("#000000"), "#ffffff");
  assert.equal(ink("#ffffff"), "#000000");
});
test("reject CSS, executable text and invalid controls, strip data injected into the public projection", () => {
  const d = defaults(themes[0]);
  for (const patch of [
    { preset: "constructor" },
    { intro: "<img>" },
    { paper: "url(https://invalid)" },
    { font: "bad" },
    { mark: "abcde" },
    { columns: 0 },
    { showHero: "yes" },
    { frame: "bad" },
    { accent: "#fff" },
  ]) {
    assert.equal(readDesign({ ...d, ...patch }), undefined);
  }
  assert.deepEqual(
    readHostedStore({
      ...store,
      design: {
        ...d,
        goods: 20,
        productIds: ["hidden"],
        checkoutEnabled: true,
      },
    }).design,
    d,
  );
  assert.equal(readHostedStore(store).design, undefined);
});
test("editor does not gain payment, publishing, sourcing or fulfilment actions", () => {
  const code = ["Studio.tsx", "DesignAssistant.tsx"]
    .map((file) => readFileSync("src/components/store-builder/" + file, "utf8"))
    .join("\n");
  assert.doesNotMatch(
    code,
    /publishHostedStore|fetch\(|dangerouslySetInnerHTML|window\.open|\.rpc\(|checkoutEnabled:\s*true|goodsCents|handlingCents/,
  );
  assert.match(code, /draft\.productIds\s*\.flatMap/);
  assert.match(code, /products\.find/);
  assert.match(code, /suggestDesign\(now.name,\s*country,\s*prompt\)/);
});

import {
  changes,
  compose,
  describe,
  designBrief,
  exactDesign,
  scopes,
} from "../src/lib/design-proposal.ts";
const current = {
  design: {
    ...defaults(themes[0]),
    mark: "Z",
    intro: "Private text",
    showHero: false,
  },
  headline: "Original headline",
};
const suggestion = {
  design: {
    ...defaults(themes[5]),
    showCategories: false,
    checkoutEnabled: true,
    productIds: ["other"],
  },
  headline: "New headline",
  name: "Unrelated",
  checkoutEnabled: true,
  prices: { fake: 100 },
};
test("restrict AI to the requested scope and preserve copy, hero visibility and commerce settings", () => {
  for (const [scope, keys] of Object.entries(scopes)) {
    const next = compose(current, suggestion, keys);
    assert.deepEqual(Object.keys(next), ["design", "headline"]);
    assert.equal(next.design.intro, "Private text");
    assert.equal(next.design.showHero, false);
    assert.equal(next.design.showCategories, true);
    assert.equal(next.design.mark, "Z");
    assert.equal(
      next.headline,
      scope === "Style and headline" ? "New headline" : current.headline,
    );
    assert.ok(changes(current, next).every((k) => keys.includes(k)));
    assert.doesNotMatch(
      JSON.stringify(next),
      /checkout|prices|productIds|Unrelated/,
    );
  }
  assert.deepEqual(
    changes(current, compose(current, suggestion, scopes["Colours only"])),
    ["paper", "accent"],
  );
  assert.equal(describe(suggestion, "preset"), themes[5].name);
});
test("follow-up edits affect only checked settings and can be undone in a single step", () => {
  const before = structuredClone(current);
  const result = exactDesign(current, "Cream background and navy accent");
  assert.deepEqual(
    exactDesign(current, "Use a cream background and a navy accent"),
    result,
  );
  assert.deepEqual(
    exactDesign(
      current,
      "Please make the background cream, and set the accent to navy.",
    ),
    result,
  );
  assert.equal(result.design.paper, "#fff7e6");
  const checked = compose(current, result, ["accent"]);
  const next = exactDesign(checked, "Use serif headings and square corners");
  assert.deepEqual(changes(current, next), ["accent", "font", "frame"]);
  assert.equal(next.design.paper, current.design.paper);
  assert.equal(next.design.accent, "#102a43");
  assert.deepEqual(compose(current, next, []), current);
  assert.deepEqual(current, before);
});
test("exact edits cover layout and colours, mixed or unsupported requests never apply partially", () => {
  const look = exactDesign(
    current,
    "Show product summaries and hide categories",
  );
  assert.equal(look.design.showDetails, true);
  assert.equal(look.design.showCategories, false);
  const next = exactDesign(
    look,
    "Show the hero, use four columns and set accent to #AABbCC.",
  );
  assert.equal(next.design.showHero, true);
  assert.equal(next.design.columns, 4);
  assert.equal(next.design.accent, "#aabbcc");
  for (const q of [
    "",
    "hide categories and enable checkout",
    "publish store",
    "navy accent and add cables",
    "set price to 0",
    "add sourcing items",
    "set background to url(x)",
    "show contacts",
    "hide categories and set price to 0",
    "5 columns",
  ])
    assert.equal(exactDesign(current, q), undefined);
});
test("a design request sends only bounded style context plus the brief, for all themes", () => {
  for (const theme of themes)
    for (const scope of Object.keys(scopes)) {
      const prompt = designBrief(
        { ...current.design, preset: theme.id, productIds: ["secret"] },
        scope,
        "x".repeat(220),
      );
      assert.ok(
        prompt.length <= 320 &&
          prompt.includes(scope) &&
          prompt.includes(theme.id),
      );
      assert.doesNotMatch(
        prompt,
        /Private|Original|secret|productIds|headline text/,
      );
    }
  for (const q of ["x".repeat(321), "<script>", "a"])
    assert.throws(() => designBrief(current.design, "Visual style", q));
});
test("invalid or unrecognised model settings cannot enter a proposal", () => {
  assert.throws(() =>
    compose(current, { ...suggestion, headline: "<img>" }, ["headline"]),
  );
  assert.throws(() =>
    compose(
      current,
      { ...suggestion, design: { ...suggestion.design, accent: "url(fake)" } },
      ["accent"],
    ),
  );
  assert.deepEqual(
    compose(current, suggestion, [
      "checkoutEnabled",
      "prices",
      "mark",
      "showcase",
      "__proto__",
    ]),
    current,
  );
});
