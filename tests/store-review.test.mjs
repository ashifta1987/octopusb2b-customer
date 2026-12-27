import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import {
  candidate,
  compareStore,
  launchChecks,
} from "../src/lib/store-review.ts";
import { readDraft } from "../src/lib/store-builder.ts";
import { freshContent } from "../src/lib/studio-content.ts";
import { defaults, themes } from "../src/lib/store-design.ts";

const id = "aaaaaaaa-1000-4000-8000-000000000001",
  other = "aaaaaaaa-1000-4000-8000-000000000002";
const product = {
  id,
  title: "Dish soap dispenser",
  minQty: 1,
  category: "Kitchen",
  goods: 333,
  description: "Dispenses soap.",
  image:
    "https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/soap.png",
  internal: "do-not-return",
};
const draft = readDraft({
  name: "Kitchen",
  theme: "sea",
  country: "GB",
  email: "info@example.com",
  returns: "Contact the store.",
  prices: { [id]: 2599 },
  productIds: [id],
});
const approved = new Set([id]);
const live = candidate(draft, [product], approved);
test("requires the exact selection, stock and a safe dropshipping image", () => {
  for (const [d, offers, allow] of [
    [draft, [], approved],
    [draft, [product], new Set()],
    [draft, [{ ...product, id: other }], approved],
    [
      draft,
      [{ ...product, image: "https://untrusted.invalid/image.png" }],
      approved,
    ],
    [{ ...draft, productIds: [id, id] }, [product], approved],
    [{ ...draft, prices: {} }, [product], approved],
  ])
    assert.equal(candidate(d, offers, allow), null);
  assert.equal(live.products[0].priceCents, 2599);
  assert.equal(live.checkoutEnabled, false);
});
test("no changes on identical draft, no private data and all fields for first publication", () => {
  const result = compareStore(live, live, other);
  assert.ok(result.every((r) => !r.changed));
  assert.ok(compareStore(null, live).every((r) => !r.before && r.changed));
  for (const value of [
    id,
    "do-not-return",
    "goods",
    "333",
    "feeBp",
    "productIds",
  ])
    assert.ok(!JSON.stringify(result).includes(value));
});
test("compares changed prices, text, artwork, search visibility and collections", () => {
  const studio = {
    ...freshContent(),
    logo: other,
    searchable: true,
    groups: [{ title: "Kitchen", ids: [id] }],
    copy: { [id]: "New copy" },
  };
  const next = candidate(
    { ...draft, design: defaults(themes[0]), studio, prices: { [id]: 2999 } },
    [product],
    approved,
  );
  const changed = compareStore(live, next).filter((r) => r.changed);
  for (const label of [
    "Product 1 · Retail price",
    "Product 1 · Description",
    "Product 1 · Collections",
    "Search indexing",
    "Logo",
    "Theme",
  ])
    assert.ok(changed.some((r) => r.label === label));
  assert.ok(
    changed.some(
      (r) => r.before?.value === "$25.99" && r.after?.value === "$29.99",
    ),
  );
  assert.ok(compareStore(next, next, id).every((r) => !r.changed));
  assert.ok(
    compareStore(next, live, id).some(
      (r) => r.label === "Logo" && r.changed && !r.after,
    ),
  );
});
test("checklist catches low margins, missing quotes and invalid contact details", () => {
  const ready = { live: [product], low: [], held: [] };
  const pass = (d, r = ready, p = "ready") =>
    launchChecks(d, r, p).every((c) => c.ok);
  assert.ok(pass(draft));
  assert.ok(!pass({ ...draft, email: "bad" }));
  assert.ok(!pass({ ...draft, returns: " " }));
  assert.ok(!pass(draft, ready, "loading"));
  assert.ok(!pass(draft, { ...ready, low: [product] }));
  assert.ok(!pass(draft, { ...ready, live: [{ id: other }] }));
});

// Run the action with read-only test doubles. No network or merchant writes.
const doubles = {
  "@/lib/viewer":
    "export const getViewer=async()=>({user:{},orgIds:['merchant'],supabase:{}})",
  "@/lib/builder-catalogue":
    "export const savedStore=async()=>({saved:globalThis.reviewFixture});export const builderRows=async()=>globalThis.reviewRows",
  "@/lib/hosted-store-server":
    "export const readPublicStore=async()=>globalThis.liveFixture",
  "./hosted-actions":
    "export const hostedStoreStatus=async()=>({ok:true,handle:globalThis.reviewHandle})",
};
registerHooks({
  resolve(spec, ctx, next) {
    if (Object.hasOwn(doubles, spec))
      return {
        shortCircuit: true,
        url: "data:text/javascript," + encodeURIComponent(doubles[spec]),
      };
    if (spec.startsWith("@/lib/") || spec === "./store-builder")
      return next(
        new URL("../src/lib/" + spec.split("/").pop() + ".ts", import.meta.url)
          .href,
        ctx,
      );
    return next(spec, ctx);
  },
});
const { reviewWebsite, shopperProducts } =
  await import("../src/app/dropship/store-builder/review-actions.ts");
test("review checks merchant permission, current saved revision, missing website and stale eligibility", async () => {
  globalThis.reviewFixture = {
    can_edit: false,
    revision: 13,
    draft,
    my_products: [product],
  };
  globalThis.reviewRows = [
    { status: { eligible: true }, row: { product_id: id } },
  ];
  globalThis.reviewHandle = other;
  globalThis.liveFixture = live;
  assert.equal((await reviewWebsite(draft)).ok, false);
  globalThis.reviewFixture.can_edit = true;
  assert.equal(
    (await reviewWebsite({ ...draft, headline: "stale" })).ok,
    false,
  );
  const result = await reviewWebsite(draft);
  assert.equal(result.ok, true);
  assert.equal(result.revision, 13);
  assert.ok(result.rows.every((r) => !r.changed));
  assert.ok(!JSON.stringify(result).includes(id));
  globalThis.liveFixture = null;
  assert.equal((await reviewWebsite(draft)).ok, false);
  globalThis.reviewHandle = null;
  assert.equal((await reviewWebsite(draft)).published, false);
  globalThis.reviewRows = [];
  assert.equal((await reviewWebsite(draft)).ok, false);
});

test("shopper preview rechecks the saved selection, requires edit permission, and exposes only retail fields", async () => {
  globalThis.reviewFixture = {
    can_edit: false,
    revision: 13,
    draft,
    my_products: [product, { ...product, id: other, title: "Other product" }],
  };
  globalThis.reviewRows = [
    { status: { eligible: true }, row: { product_id: id } },
  ];
  assert.ok((await shopperProducts(draft)).error);
  globalThis.reviewFixture.can_edit = true;
  assert.ok((await shopperProducts({ ...draft, productIds: [other] })).error);
  assert.ok((await shopperProducts({ ...draft, prices: { [id]: 1 } })).error);
  const result = await shopperProducts(draft);
  assert.equal(result.products.length, 1);
  assert.equal(result.products[0].priceCents, 2599);
  assert.equal(result.products[0].title, "Dish soap dispenser");
  for (const text of [
    "goods",
    "handling",
    "internal",
    id,
    other,
    "Other product",
    "checkout",
    "draft",
    "email",
    "private",
  ])
    assert.ok(!JSON.stringify(result).includes(text));
  globalThis.reviewRows[0].status.eligible = false;
  assert.ok((await shopperProducts(draft)).error);
  globalThis.reviewRows[0].status.eligible = true;
  globalThis.reviewFixture.my_products = [];
  assert.ok((await shopperProducts(draft)).error);
});
