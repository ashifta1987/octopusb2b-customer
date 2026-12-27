import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { themes, defaults, restyle, readDesign, ink } from "../src/lib/store-design.ts";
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
const styles = readFileSync("src/components/store-builder/StoreCanvas.module.css", "utf8");
test("50 theme signatures and ten implemented compositions", () => {
  assert.equal(themes.length, 50);
  assert.equal(new Set(themes.map((t) => t.id)).size, 50);
  assert.equal(new Set(themes.map((t) => t.layout)).size, 10);
  assert.equal(new Set(themes.map((t) => [t.layout, t.art, t.font, t.frame, t.columns].join("/"))).size, 50);
  for (const t of themes) {
    if (t.layout !== "split") assert.match(styles, new RegExp("data-layout=[\"']?" + t.layout));
    const d = defaults(t);
    assert.deepEqual(readDesign(d), d);
    assert.deepEqual(readDraft({ design: d }).design, d);
    assert.deepEqual(readHostedStore({ ...store, design: d }).design, d);
    assert.equal(readHostedStore({ ...store, design: d, checkoutEnabled: true }), null);
  }
});
test("restyling keeps merchant copy and switches the design only", () => {
  const d = { ...defaults(themes[0]), mark: "ZS", intro: "For your kitchen", showCategories: false };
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
    readHostedStore({ ...store, design: { ...d, goods: 20, productIds: ["hidden"], checkoutEnabled: true } })
      .design,
    d,
  );
  assert.equal(readHostedStore(store).design, undefined);
});
test("editor does not gain payment, publishing, sourcing or fulfilment actions", () => {
  const code = readFileSync("src/components/store-builder/Studio.tsx", "utf8");
  assert.doesNotMatch(
    code,
    /publishHostedStore|fetch\(|dangerouslySetInnerHTML|window\.open|\.rpc\(|checkoutEnabled:\s*true|goodsCents|handlingCents/,
  );
  assert.match(code, /draft\.productIds\s*\.flatMap/);
  assert.match(code, /products\.find/);
  assert.match(code, /suggestDesign\(now.name,\s*draft.country,\s*brief\)/);
});
