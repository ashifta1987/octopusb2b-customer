import test from "node:test";
import assert from "node:assert/strict";
import {
  checkMessage,
  chosenItems,
  contextFor,
  revise,
  guide,
  previewOf,
} from "../src/lib/store-conversation.ts";
import { freshContent } from "../src/lib/studio-content.ts";
import { readDraft } from "../src/lib/store-builder.ts";
const id = "aaaaaaaa-aaaa-4000-8000-aaaaaaaaaaaa",
  other = "bbbbbbbb-bbbb-4000-8000-bbbbbbbbbbbb";
const p = {
  id,
  title: "Dish soap dispenser",
  image:
    "https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/soap.png",
  description: "Approved photo and description",
  goodsCents: 700,
  handlingCents: 100,
  category: "Kitchen",
  minQty: 1,
};
const products = [p, { ...p, id: other, title: "Unselected" }];
const shipping = new Map([[id, { cents: 200 }]]);
const base = readDraft({
  productIds: [id],
  name: "Zayad",
  country: "GB",
  prices: { [id]: 2599 },
  feeBp: 300,
  email: "store@example.test",
  returns: "Enquiries only",
  studio: {
    ...freshContent(),
    story: "Keep the original",
    pages: [
      { slug: "about", enabled: false, label: "Studio", body: "Merchant text" },
    ],
  },
});
const turn = (message, current = base, patch = {}) =>
  revise({
    base,
    current,
    products,
    shipping,
    message,
    plan: guide(message, current),
    guided: true,
    ...patch,
  });
const request =
  "Create my kitchen store using my selected dropshipping products, apply a 40% markup, design a premium website, generate banners and prepare everything for my approval.";
test("merchant brief composes a single private, selected-only design and delivered-cost markup", () => {
  const old = structuredClone(base);
  const result = turn(request);
  assert.deepEqual(base, old);
  assert.deepEqual(result.draft.productIds, [id]);
  assert.deepEqual(result.draft.prices, { [id]: 1400 });
  assert.equal(result.lines[0].margin, 2557);
  assert.equal(result.draft.design.preset, "atelier");
  assert.equal(result.draft.studio.promo.product, id);
  assert.equal(result.draft.studio.order[0], "banner");
  const preview = previewOf(result.draft, products);
  assert.equal(preview.checkoutEnabled, false);
  assert.equal(preview.studio.promo.slot, 1);
  assert.doesNotMatch(
    JSON.stringify(preview),
    /aaaaaa|Unselected|goodsCents|handlingCents|Merchant text/,
  );
});
test("iterative edits retain prior prices, photos, content and merchandising until explicitly changed", () => {
  const a = turn(request);
  const b = turn("Make it warmer", a.draft);
  assert.equal(b.draft.design.preset, "linen");
  assert.equal(b.draft.prices[id], 1400);
  assert.equal(b.draft.studio.story, "Keep the original");
  assert.equal(b.draft.studio.promo.product, id);
  const c = turn("Use a ribbon banner and add starter pages", b.draft);
  assert.equal(c.draft.studio.pages.length, 4);
  assert.deepEqual(c.draft.studio.pages[0], base.studio.pages[0]);
  assert.equal(c.draft.studio.promo.style, "ribbon");
  const d = turn("Remove banner", c.draft);
  assert.equal(d.draft.studio.promo, undefined);
  assert.equal(turn("Restore saved prices", d.draft).draft.prices[id], 2599);
  assert.equal(
    turn("Use serif headings and navy accent", c.draft).draft.design.accent,
    "#102a43",
  );
});
test("margin accounts for fees and differs from markup, with exact cent rounding", () => {
  const a = turn("40% margin");
  assert.ok(a.lines[0].margin >= 4000);
  assert.equal(a.lines[0].price, 1755);
  assert.equal(turn("markup of 40.01%").lines[0].price, 1401);
  assert.throws(() => turn("1% markup"), /15%/);
  for (const q of [
    "markup -40%",
    "40%",
    "30% margin and 25% markup",
    "no 30% price",
    "100% margin",
    "publish the shop",
    "sourcing items",
    "Enable checkout",
    "free shipping worldwide",
    "set price to $1",
  ])
    assert.throws(() => checkMessage(q), q);
});
test("missing selection, unavailable stock, quotes and unrelated data cannot create a proposal", () => {
  assert.throws(() => turn(request, base, { products: [] }));
  assert.throws(() => turn(request, base, { shipping: new Map() }));
  assert.throws(() => chosenItems({ ...base, productIds: [id, id] }, products));
  assert.throws(() => chosenItems(base, [{ ...p, image: null }]));
  assert.throws(() => chosenItems(base, [{ ...p, minQty: 2 }]));
  assert.throws(() => chosenItems({ ...base, productIds: [] }, []));
  assert.throws(() =>
    chosenItems(
      { ...base, productIds: [] },
      Array.from({ length: 21 }, () => p),
    ),
  );
});
test("model may return design fields only, never authorise a price, product or publication", () => {
  const plan = {
    ...guide(request, base),
    productIds: [other],
    prices: { [id]: 1 },
    checkoutEnabled: true,
    email: "wrong",
    feeBp: 0,
    studio: { promo: { product: other } },
    bannerTitle: "Kitchen finds",
  };
  const args = { plan, guided: false };
  const { draft } = turn("Make it warmer", base, args);
  assert.deepEqual(draft.productIds, [id]);
  assert.equal(draft.prices[id], 2599);
  assert.equal(draft.studio.promo.product, id);
  assert.equal(draft.email, base.email);
  assert.equal(draft.feeBp, 300);
  assert.equal(draft.checkoutEnabled, undefined);
  assert.doesNotMatch(contextFor(draft), /aaaaaa|2599|store@|Merchant text/);
  for (const patch of [
    { accent: "url(test)" },
    { name: "<tag>" },
    { question: "Which one?" },
    { theme: "wrong" },
    { bannerTitle: "Free shipping" },
    { banner: "external" },
  ])
    assert.throws(() =>
      turn("Make it warmer", base, { ...args, plan: { ...plan, ...patch } }),
    );
});
test("a first store starts from verified My Products only and fills missing prices", () => {
  const empty = readDraft({ country: "GB" });
  const result = turn(
    'Create a store called "Leaf" with starter pages',
    empty,
    { base: empty, products: [p] },
  );
  assert.equal(result.draft.name, "Leaf");
  assert.equal(result.lines.length, 1);
  assert.ok(result.lines[0].price > 1000);
  assert.equal(previewOf(result.draft, [p]).email, "");
});
