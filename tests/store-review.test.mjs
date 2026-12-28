import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import {
  candidate,
  compareStore,
  launchChecks,
  setupGuide,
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
    "export const suggestDesign=async(...args)=>globalThis.bannerModel(...args);export const hostedStoreStatus=async()=>({ok:true,handle:globalThis.reviewHandle})",
};
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "./review-actions") return next("./review-actions.ts", ctx);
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

const { preparePromotion } =
  await import("../src/app/dropship/store-builder/promotion-actions.ts");
test("banner action gates model use on the current saved selection, permission and stock", async () => {
  globalThis.reviewFixture = {
    can_edit: false,
    revision: 13,
    draft,
    my_products: [product, { ...product, id: other }],
  };
  globalThis.reviewRows = [
    { status: { eligible: true }, row: { product_id: id } },
  ];
  let calls = 0;
  globalThis.bannerModel = (...args) => {
    calls++;
    assert.doesNotMatch(
      JSON.stringify(args),
      /2599|do-not-return|aaaaaaa|goods|"prices"|productIds/,
    );
    return {
      ok: true,
      headline: "Kitchen edit",
      design: defaults(themes[1]),
      checkoutEnabled: true,
    };
  };
  const brief = "A warm editorial feel";
  assert.ok((await preparePromotion(draft, id, brief)).error);
  globalThis.reviewFixture.can_edit = true;
  assert.ok((await preparePromotion(draft, other, brief)).error);
  assert.ok(
    (await preparePromotion({ ...draft, headline: "stale" }, id, brief)).error,
  );
  globalThis.reviewRows[0].status.eligible = false;
  assert.ok((await preparePromotion(draft, id, brief)).error);
  globalThis.reviewRows[0].status.eligible = true;
  assert.ok((await preparePromotion(draft, id)).checkedAt);
  assert.equal(calls, 0);
  const seen = { title: product.title, image: product.image, priceCents: 2599 };
  for (const patch of [
    { priceCents: 2999 },
    { title: "Replacement" },
    { image: product.image + "2" },
  ])
    assert.ok(
      (await preparePromotion(draft, id, brief, { ...seen, ...patch })).error,
    );
  assert.equal(calls, 0);
  const result = await preparePromotion(draft, id, brief, seen);
  assert.equal(calls, 1);
  assert.equal(result.style, "editorial");
  assert.equal(result.heading, "Kitchen edit");
  assert.deepEqual(Object.keys(result.brand).sort(), [
    "accent",
    "font",
    "frame",
    "paper",
  ]);
  assert.ok(!JSON.stringify(result).includes("checkoutEnabled"));
  globalThis.bannerModel = () => {
    globalThis.reviewRows[0].status.eligible = false;
    return {
      ok: true,
      headline: "Home essentials",
      design: defaults(themes[0]),
    };
  };
  assert.ok((await preparePromotion(draft, id, brief, seen)).error);
  globalThis.reviewRows[0].status.eligible = true;
  globalThis.bannerModel = () => ({
    ok: true,
    headline: "Claim 30% off",
    design: defaults(themes[0]),
  });
  assert.ok((await preparePromotion(draft, id, brief)).error);
  globalThis.bannerModel = () => ({
    ok: false,
    message: "Daily limit reached",
  });
  assert.equal(
    (await preparePromotion(draft, id, brief)).error,
    "Daily limit reached",
  );
});
test("launch review shows promotion text, layout and product without IDs", () => {
  const studio = {
    ...freshContent(),
    promo: {
      product: id,
      heading: "Kitchen edit",
      label: "In focus",
      style: "editorial",
    },
  };
  const next = candidate(
    { ...draft, design: defaults(themes[0]), studio },
    [product],
    approved,
  );
  const edits = compareStore(live, next).filter((x) => x.changed);
  assert.ok(
    edits.some(
      (x) =>
        x.label === "Promotion headline" && x.after.value === "Kitchen edit",
    ),
  );
  assert.ok(
    edits.some(
      (x) => x.label === "Featured product" && x.after.value === product.title,
    ),
  );
  assert.ok(!JSON.stringify(edits).includes(id));
});

const { checkStoreConversation } =
  await import("../src/app/dropship/store-builder/review-actions.ts");
test("conversation rechecks saved order, edit rights, costs, stock and My Products", async () => {
  globalThis.reviewFixture = {
    can_edit: false,
    draft,
    my_products: [product, { ...product, id: other }],
  };
  globalThis.reviewRows = [
    {
      status: { eligible: true },
      row: { product_id: id, processing_cents: 95 },
    },
  ];
  assert.equal(await checkStoreConversation(draft, [id]), null);
  globalThis.reviewFixture.can_edit = true;
  assert.equal(await checkStoreConversation(draft, [other]), null);
  assert.equal(
    await checkStoreConversation({ ...draft, name: "Changed" }, [id]),
    null,
  );
  assert.equal(await checkStoreConversation(draft, [id, id]), null);
  assert.equal(
    (await checkStoreConversation(draft, [id]))[0].handlingCents,
    95,
  );
  globalThis.reviewRows[0].status.eligible = false;
  assert.equal(await checkStoreConversation(draft, [id]), null);
  globalThis.reviewRows[0].status.eligible = true;
  globalThis.reviewFixture.my_products = [];
  assert.equal(await checkStoreConversation(draft, [id]), null);
});

test("setup follows missing details and only offers review when all checks pass", () => {
  const ok = {live:[product],low:[],held:[]};
  const target = (patch, review = ok, phase = "ready", unavailable = false) =>
    setupGuide({...draft,...patch},review,phase,unavailable).target;
  assert.equal(target({country:""}), "setup-destination");
  assert.equal(target({productIds:[]}), "agent-brand");
  assert.equal(target({}, ok, "loading", true), "setup-destination");
  assert.equal(target({}, ok, "ready", true), "agent-brand");
  assert.equal(target({prices:{}}, {live:[],low:[product],held:[{id}]}), "setup-prices");
  assert.equal(target({name:""}), "setup-name");
  assert.equal(target({email:"invalid",returns:""}), "setup-support");
  assert.equal(target({returns:""}), "setup-returns");
  assert.equal(target({}), "setup-review");
  assert.equal(setupGuide(draft,ok,"ready",false).ready,4);
});
