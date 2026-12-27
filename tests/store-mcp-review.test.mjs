import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { issuer, sku, productId } from "../src/lib/store-mcp.ts";
import { readDraft } from "../src/lib/store-builder.ts";
import { freshContent } from "../src/lib/studio-content.ts";
import { starterPages } from "../src/lib/store-pages.ts";
import { parseOptions } from "../src/lib/store-mcp-proposal.ts";
import {
  approvedDraft,
  rebuild,
  snapshot,
  differences,
} from "../src/lib/store-mcp-review.ts";

const options = parseOptions({ theme: "pearl", banner: "ribbon" });
const base = readDraft({
  country: "GB",
  name: "Kitchen",
  productIds: [productId],
  prices: { [productId]: 2599 },
  email: "help@example.test",
  returns: "Keep this policy",
  studio: {
    ...freshContent(),
    story: "Existing story",
    seoTitle: "Keep SEO",
    copy: { [productId]: "Saved copy" },
    pages: [{ ...starterPages()[0], body: "Original about" }],
  },
});
const item = {
  id: productId,
  image:
    "https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/item.png",
  title: "Dispenser",
  description: "Press top",
  category: "Kitchen",
  minQty: 1,
  goodsCents: 700,
  handlingCents: 100,
};
const review = {
  draft: base,
  owner: "user:org",
  item,
  options,
  revision: 15,
  stock: 5,
  delivery: { cents: 200, daysMin: 4, daysMax: 7 },
};
const turns = ["Make it warmer", "40% markup"].map((message) => ({
  message,
  guided: true,
  plan: null,
}));
const approval = (r = review, steps = turns) => ({
  approved: true,
  revision: r.revision,
  expected: snapshot(r),
  turns: steps,
  options: r.options,
  proposal: JSON.stringify(readDraft(rebuild(r, steps).draft)),
});
test("private proposal merges only into the existing one-product UK draft", () => {
  const before = JSON.stringify(base);
  const next = approvedDraft(review, approval());
  assert.equal(next.studio.pages.length, 4);
  assert.equal(next.studio.pages[0].body, "Original about");
  assert.equal(next.studio.story, "Existing story");
  assert.equal(next.studio.copy[productId], "Saved copy");
  assert.equal(next.studio.seoTitle, "Keep SEO");
  assert.equal(next.returns, base.returns);
  assert.equal(next.email, base.email);
  assert.equal(JSON.stringify(base), before);
  assert.equal(next.design.preset, "linen");
  assert.equal(next.studio.promo.style, "ribbon");
  assert.equal(next.prices[productId], 1400);
  assert.ok(
    differences(base, next).some(
      (d) =>
        d.label === "UK retail (USD)" &&
        d.before === "$25.99" &&
        d.after === "$14.00",
    ),
  );
  assert.equal(rebuild(review).draft.design.preset, "pearl");
  assert.equal(
    rebuild(review, turns.slice(0, 1)).draft.prices[productId],
    2599,
  );
  assert.equal(
    rebuild(review, [
      ...turns,
      { message: "Restore saved prices", guided: true },
    ]).draft.prices[productId],
    2599,
  );
});
test("review cannot accept changes to merchant, selection, stock, quote, approved text or revision", () => {
  const a = approval();
  for (const patch of [
    { owner: "user:other" },
    { stock: 4 },
    { delivery: { ...review.delivery, cents: 201 } },
    { revision: 16 },
    { options: parseOptions({ theme: "linen" }) },
    { item: { ...item, title: "Changed" } },
    { draft: { ...base, headline: "Other edit" } },
  ])
    assert.throws(() => approvedDraft({ ...review, ...patch }, a));
  for (const patch of [
    { approved: false },
    { revision: 16 },
    { proposal: "{}" },
    { turns: [] },
    { turns: Array(12).fill(turns[0]) },
    { expected: "" },
  ])
    assert.throws(() => approvedDraft(review, { ...a, ...patch }));
  for (const patch of [
    { stock: 0 },
    { item: { ...item, id: "sourcing" } },
    { draft: { ...base, productIds: [] } },
    { draft: { ...base, productIds: [productId, "extra"] } },
    { draft: { ...base, country: "AE" } },
  ])
    assert.throws(() => rebuild({ ...review, ...patch }));
  for (const message of [
    "Enable checkout",
    "Publish my store",
    "Use sourcing",
    "Set 1% markup",
  ])
    assert.throws(() => rebuild(review, [{ guided: true, message }]));
});
test("a model refinement cannot change prices, contact details, checkout or the product through plan fields", () => {
  const result = rebuild(review, [
    {
      message: "Make it dark",
      guided: false,
      plan: {
        theme: "eclipse",
        banner: "keep",
        pages: false,
        question: "",
        font: "keep",
        name: "",
        headline: "",
        email: "wrong",
        productIds: ["other"],
        prices: { [productId]: 1 },
        checkoutEnabled: true,
      },
    },
  ]);
  assert.equal(result.draft.design.preset, "eclipse");
  assert.equal(result.draft.email, base.email);
  assert.equal(result.draft.checkoutEnabled, undefined);
  assert.deepEqual(result.draft.prices, base.prices);
  assert.deepEqual(result.draft.productIds, base.productIds);
});

function actions() {
  const state = {
    viewer: { user: { id: "user" }, orgIds: ["org"] },
    origin: issuer,
    auth: null,
    canEdit: true,
    revision: 15,
    eligible: true,
    stock: 5,
    quote: 200,
    writes: [],
    access: true,
    offer: item,
  };
  const deps = {
    process: { env: { VERCEL_ENV: "production" } },
    cookies: async () => ({ get: () => null }),
    headers: async () => ({
      get: (k) => (k === "origin" ? state.origin : state.auth),
    }),
    getViewer: async () => state.viewer,
    savedStore: async () => ({
      off: false,
      saved: { revision: state.revision, can_edit: state.canEdit, draft: base },
    }),
    builderRows: async () => [
      {
        status: { eligible: state.eligible },
        row: {
          product_id: productId,
          processing_cents: 100,
          category: "Kitchen",
        },
        offer: state.offer && { ...state.offer, goods: 700 },
      },
    ],
    consent: async () =>
      state.access
        ? {
            product: {
              ...item,
              sku,
              market: "GB",
              currency: "USD",
              retail_cents: 2599,
              sellable: state.stock,
              checked_at: new Date().toISOString(),
            },
          }
        : null,
    issuer,
    sku,
    productId,
    parseOptions,
    approvedDraft,
    rebuild,
    readDraft,
    POSTCODE_COOKIE: "pc",
    scopedPostcode: () => "",
    builderPostcode: () => "",
    builderParcel: () => ({ parcel: {} }),
    quoteBatch: async () =>
      Response.json({
        results: [
          {
            id: productId,
            cheapest: { priceMinor: state.quote, daysMin: 4, daysMax: 7 },
          },
        ],
      }),
    saveDraft: async (draft, rev) => {
      if (rev !== state.revision) return { ok: false };
      state.writes.push(draft);
      return { ok: true, revision: ++state.revision };
    },
  };
  const source = readFileSync(
    "src/app/dropship/store-builder/proposal-actions.ts",
    "utf8",
  )
    .replace(/^import [\s\S]*?;$/gm, "")
    .replace(/^export /gm, "");
  return {
    ...Function(
      ...Object.keys(deps),
      stripTypeScriptTypes(source) +
        "\nreturn {beginAccountReview,saveAccountProposal};",
    )(...Object.values(deps)),
    state,
  };
}
test("merchant action saves the approved result once using compare-and-set, never on read or retry", async () => {
  const { beginAccountReview, saveAccountProposal, state } = actions();
  const initial = await beginAccountReview(options, 15);
  assert.ok(initial);
  assert.equal(state.writes.length, 0);
  const a = approval(initial);
  assert.equal(
    (await saveAccountProposal({ ...a, approved: false })).ok,
    false,
  );
  assert.equal(state.writes.length, 0);
  assert.deepEqual(await saveAccountProposal(a), { ok: true, revision: 16 });
  assert.equal((await saveAccountProposal(a)).ok, false);
  assert.deepEqual(state.writes, [rebuild(initial, turns).draft]);
});
test("merchant action refuses unauthorized and stale approvals without writing", async () => {
  for (const patch of [
    { viewer: { user: null } },
    { viewer: { user: { id: "user" }, orgIds: ["org", "org2"] } },
    { viewer: { user: { id: "other" }, orgIds: ["org"] } },
    { origin: "https://invalid.example" },
    { auth: "Bearer test" },
    { canEdit: false },
    { eligible: false },
    { access: false },
    { stock: 0 },
    { stock: 4 },
    { quote: 201 },
    { quote: 0 },
    { offer: null },
    { revision: 16 },
  ]) {
    const { beginAccountReview, saveAccountProposal, state } = actions();
    const a = approval(await beginAccountReview(options, 15));
    Object.assign(state, patch);
    assert.equal(
      (await saveAccountProposal(a)).ok,
      false,
      JSON.stringify(patch),
    );
    assert.equal(state.writes.length, 0);
  }
});
