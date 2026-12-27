import test from "node:test";
import assert from "node:assert/strict";
import {
  version,
  validSelection,
  allowed,
  changes,
  previewVersion,
} from "../src/lib/store-versions.ts";
import { defaults, themes } from "../src/lib/store-design.ts";
import { freshContent } from "../src/lib/studio-content.ts";
import { readDraft } from "../src/lib/store-builder.ts";
const id = "652ac5a5-272d-48ec-be57-e8c40b98fa54",
  other = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const item = {
  id,
  minQty: 1,
  title: "Dish soap dispenser",
  category: "Kitchen",
  description: "Press to dispense",
  image:
    "https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/soap.png",
};
const base = readDraft({
  productIds: [id],
  prices: { [id]: 2599 },
  country: "GB",
  email: "help@example.test",
  name: "Sample",
  theme: "sea",
  returns: "Current policy",
});
const at = "2026-12-26T00:00:00Z";
const v = (patch = {}, n = 1) =>
  version({ ...base, ...patch }, [id], n, at, "");
const current = v({ design: defaults(themes[0]), studio: freshContent() }, 15);
const classic = v(
  {
    name: "Earlier shop",
    email: "old@example.test",
    prices: { [id]: 5 },
    checkoutEnabled: true,
    productIds: [other],
  },
  13,
);
const data = {
  base,
  current,
  past: [classic],
  items: [item],
  scope: "merchant",
  checked: at,
};
const request = {
  op: "restore",
  revision: 15,
  target: 13,
  label: "",
  previous: "",
  scope: "merchant",
};
test("both panes use current selected items, retail, contact and checkout settings", () => {
  for (const view of [classic, current]) {
    const s = previewVersion(data, view);
    assert.equal(s.email, base.email);
    assert.equal(s.returns, base.returns);
    assert.equal(s.products.length, 1);
    assert.equal(s.products[0].priceCents, 2599);
    assert.equal(s.products[0].image, item.image);
    assert.equal(s.checkoutEnabled, false);
    assert.equal(view.productIds, undefined);
  }
  assert.equal(previewVersion(data, classic).design, undefined);
  assert.ok(changes(current, classic).includes("Theme and styling"));
  assert.deepEqual(changes(current, current), []);
});
test("only selected product copy, groups and promotions may appear across all 50 designs", () => {
  for (const t of themes) {
    const studio = {
      ...freshContent(),
      copy: { [id]: "Selected copy", [other]: "Removed copy" },
      groups: [{ title: "Kitchen", ids: [id, other] }],
      promo: {
        product: other,
        style: "ribbon",
        label: "Removed banner",
        heading: "Other",
      },
    };
    const past = v({ design: defaults(t), studio });
    const store = previewVersion(data, past);
    assert.equal(store.design.preset, t.id);
    assert.equal(store.products[0].description, "Selected copy");
    assert.deepEqual(store.products[0].collections, ["Kitchen"]);
    assert.doesNotMatch(JSON.stringify(store), /Removed|aaaaaaaa/);
  }
});
test("fail closed for missing, extra, duplicate or unavailable items and invalid history", () => {
  for (const list of [
    [],
    [item, item],
    [{ ...item, id: other }],
    [{ ...item, image: null }],
    [{ ...item, minQty: 2 }],
  ]) {
    assert.equal(validSelection(base, list), false);
    assert.equal(previewVersion({ ...data, items: list }, classic), undefined);
  }
  assert.throws(() => v({ design: {} }));
  assert.throws(() => v({ studio: {} }));
  assert.equal(validSelection({ ...base, prices: {} }, [item]), false);
});
test("actions bind the exact merchant, current revision, version and prior name", () => {
  assert.ok(allowed(data, request));
  for (const patch of [
    { op: "publish" },
    { op: "checkout" },
    { op: "name", label: " " },
    { target: 7 },
    { target: 15 },
    { revision: 14 },
    { scope: "other" },
    { previous: "unknown" },
    { op: "unpin" },
  ])
    assert.equal(allowed(data, { ...request, ...patch }), false);
  assert.ok(
    allowed(data, {
      ...request,
      target: 15,
      op: "name",
      label: "Spring collection",
    }),
  );
  assert.ok(
    allowed(
      { ...data, past: [{ ...classic, label: "Before" }] },
      { ...request, op: "unpin", previous: "Before" },
    ),
  );
});
