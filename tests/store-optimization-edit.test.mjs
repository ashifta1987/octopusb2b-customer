import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { readDraft } from "../src/lib/store-builder.ts";
import { defaults, themes } from "../src/lib/store-design.ts";
import { plain, freshContent } from "../src/lib/studio-content.ts";
import {
  readPosts,
  schedule,
  starterSeries,
} from "../src/lib/promotion-calendar.ts";
import { readCampaign } from "../src/lib/store-campaign.ts";
import { photoAllowed } from "../src/lib/store-marketing.ts";
import { readSuggestion } from "../src/lib/store-seo.ts";
import {
  validTarget,
  approvedChange,
  publishedMatch,
  propose,
  initialText,
  previous,
} from "../src/lib/optimization-edit.ts";
const id = "652ac5a5-272d-48ec-be57-e8c40b98fa54";
const item = {
  id,
  title: "Dish soap dispenser",
  description:
    "Press a sponge on the top tray to dispense dish soap. A side compartment holds a scrubber.",
  image:
    "https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/soap.png",
  category: "Kitchen utensils",
  priceCents: 2599,
};
const draft = readDraft({
  productIds: [id],
  prices: { [id]: 2599 },
  country: "GB",
  name: "Example",
  theme: "sea",
  design: defaults(themes[0]),
  studio: freshContent(),
});
const calendar = schedule("2026-12-27", 7, starterSeries("New Year", item));
const sample = (tactic = "scan") =>
  structuredClone({
    item,
    draft,
    posts: tactic === "social" ? calendar : [],
    version: tactic === "social" ? 3 : 0,
    target: {
      tactic,
      season: "New Year",
      scope: "u:o",
      title: item.title,
      revision: 15,
    },
  });
const approval = (s, slot = s.version ? 1 : 0) => ({
  approved: true,
  target: s.target,
  item: s.item,
  version: s.version,
  before: previous(s, slot),
  edit: { slot, text: initialText(s, slot) },
});
test("only one currently selected and published listing may match the analytics title", () => {
  const match = (products, eligible = [item]) =>
    publishedMatch({ products }, item.title, eligible);
  assert.deepEqual(match([item]), item);
  for (const rows of [
    [],
    [item, item],
    [{ ...item, id: "other" }],
    [{ ...item, image: "sourcing.jpg" }],
  ])
    assert.equal(match(rows), undefined);
  assert.equal(match([item], []), undefined);
  assert.equal(match([item], [{ ...item, priceCents: 0 }]), undefined);
});
for (const [tactic, key] of [
  ["scan", "copy"],
  ["use", "copy"],
  ["intro", "intro"],
  ["order", "order"],
  ["search", "productSeo"],
  ["social", "caption"],
]) {
  test(
    tactic +
      " changes only the intended field and preserves checkout, prices, selection and calendar dates",
    () => {
      const s = sample(tactic),
        saved = structuredClone(s);
      const a = approval(s);
      const next = approvedChange(s, a);
      assert.ok(next);
      assert.deepEqual(s, saved);
      assert.notEqual(next.before, next.after);
      const expected = structuredClone(saved.draft);
      if (key === "intro") expected.design.intro = next.after;
      else if (key === "copy") expected.studio.copy[id] = next.after;
      else if (key === "order")
        expected.studio.order = [
          "hero",
          "banner",
          "story",
          "products",
          "collections",
        ];
      else if (key === "productSeo")
        expected.studio.productSeo = {
          [id]: { title: "", description: next.after },
        };
      assert.deepEqual(next.draft, expected);
      if (key === "caption") saved.posts[1].caption = next.after;
      assert.deepEqual(next.posts, saved.posts);
    },
  );
}
test("approval cannot drift to another account, version, product, price or prior value", () => {
  const s = sample(),
    a = approval(s);
  for (const patch of [
    { approved: false },
    { approved: "true" },
    { version: 99 },
    { before: "old" },
    { item: { ...item, priceCents: 99 } },
    { item: { ...item, image: "other.png" } },
    { item: { ...item, id: "another" } },
    { target: { ...s.target, scope: "u:other" } },
    { target: { ...s.target, revision: 14 } },
  ])
    assert.equal(approvedChange(s, { ...a, ...patch }), undefined);
  assert.ok(!validTarget({ ...s.target, tactic: "__proto__" }));
});
test("no-op, checkout claims, links, injected markup and non-social slots are rejected", () => {
  const s = sample();
  for (const text of [
    "",
    item.description,
    "Buy now",
    "<b>abc</b>",
    "https://example.org",
    "a".repeat(801),
  ])
    assert.equal(propose(s, { slot: 0, text }), undefined);
  for (const slot of [0, -1, 4])
    assert.equal(
      propose(sample("social"), { slot, text: "A short caption." }),
      undefined,
    );
  assert.equal(
    propose(sample("order"), { slot: 0, text: "change" }),
    undefined,
  );
});
const code = stripTypeScriptTypes(
  readFileSync("src/app/dropship/store-builder/optimization-actions.ts", "utf8")
    .replace(/^import [^;]+;/gm, "")
    .replace(/^export /gm, ""),
);
function actions(overrides = {}) {
  const calls = [];
  const storage = {
    can_edit: true,
    revision: 15,
    draft,
    published: { products: [item] },
  };
  const db = {
    rpc: async (name, args) => {
      calls.push([name, args]);
      if (name === "ds_studio_calendar")
        return {
          data: args.p_posts ? { version: 4 } : { version: 3, posts: calendar },
        };
      if (name === "ds_store_save") return { data: { revision: 16 } };
      throw Error();
    },
  };
  const deps = {
    readDraft,
    photoAllowed,
    readPosts,
    validTarget,
    approvedChange,
    publishedMatch,
    readCampaign,
    readSuggestion,
    plain,
    getViewer: async () => ({ user: { id: "u" }, orgIds: ["o"], supabase: db }),
    savedStore: async () => ({ saved: storage }),
    builderRows: async () => [
      {
        status: { eligible: true },
        offer: item,
        row: { product_id: id, category: item.category },
      },
    ],
    ...overrides,
  };
  const api = Function(
    ...Object.keys(deps),
    code +
      "\nreturn {previewOptimization,approveOptimization,generateOptimization,rollbackOptimization} ",
  )(...Object.values(deps));
  return { calls, storage, api, db };
}
test("loading and generating do not save, an approved draft uses the expected revision", async () => {
  const { calls, api } = actions({
    suggestCopy: async () => ({
      description: "Use a sponge to dispense the soap.",
    }),
  });
  const s = sample();
  assert.deepEqual((await api.previewOptimization(s.target)).snapshot, s);
  assert.ok((await api.generateOptimization(s.target, 0, 0)).text);
  assert.equal(calls.length, 0);
  const a = { ...approval(s), prices: { [id]: 1 }, checkoutEnabled: true };
  const r = await api.approveOptimization(a);
  assert.equal(r.revision, 16);
  assert.deepEqual(calls, [
    ["ds_store_save", { p_draft: approvedChange(s, a).draft, p_revision: 15 }],
  ]);
});
test("access loss, deselection, stock loss, conflict or missing approval prevents writes", async () => {
  const a = approval(sample());
  for (const overrides of [
    { getViewer: async () => ({ user: null }) },
    { builderRows: async () => [] },
    { builderRows: async () => [{ status: { eligible: false } }] },
  ]) {
    const { calls, api } = actions(overrides);
    assert.ok((await api.approveOptimization(a)).error);
    assert.equal(calls.length, 0);
  }
  const { storage, api, calls } = actions();
  assert.ok((await api.approveOptimization({ ...a, approved: false })).error);
  for (const patch of [
    { revision: 16 },
    { can_edit: false },
    { published: { products: [] } },
  ]) {
    Object.assign(storage, { revision: 15, can_edit: true }, patch);
    assert.ok((await api.approveOptimization(a)).error);
  }
  assert.equal(calls.length, 0);
});
test("campaign is versioned independently and stale approvals never write a post", async () => {
  const { calls, api } = actions();
  const a = approval(sample("social"));
  assert.ok((await api.approveOptimization({ ...a, version: 2 })).error);
  assert.equal(calls.filter(([, arg]) => arg.p_posts).length, 0);
  const r = await api.approveOptimization(a);
  assert.equal(r.version, 4);
  const [name, args] = calls.at(-1);
  assert.equal(name, "ds_studio_calendar");
  assert.equal(args.p_posts[1].caption, a.edit.text);
  assert.equal(args.p_version, 3);
  assert.equal(args.p_product, id);
});
test("rollback requires exact successor revision, same account, explicit action and original version", async () => {
  let current = 16;
  const restores = [];
  const { api, storage } = actions({
    designHistory: async () => ({
      data: {
        current: { revision: current },
        scope: "u:o",
        past: [{ revision: 15, label: "Original" }],
      },
    }),
    changeVersion: async (a) => {
      restores.push(a);
      return { revision: 17 };
    },
  });
  const target = sample().target;
  assert.ok((await api.rollbackOptimization(target, false)).error);
  assert.ok(
    (await api.rollbackOptimization({ ...target, scope: "u:x" }, true)).error,
  );
  current = 18;
  assert.ok((await api.rollbackOptimization(target, true)).error);
  assert.equal(restores.length, 0);
  current = 16;
  storage.revision = 17;
  const r = await api.rollbackOptimization(target, true);
  assert.deepEqual(r.draft, draft);
  assert.equal(r.revision, 17);
  assert.deepEqual(restores, [
    {
      op: "restore",
      revision: 16,
      scope: "u:o",
      target: 15,
      previous: "Original",
      label: "",
    },
  ]);
});

test("caption undo restores the original text only while the calendar version still matches", async () => {
  const { api, db } = actions();
  let posts = structuredClone(calendar),
    version = 3;
  db.rpc = async (name, a) => {
    assert.equal(name, "ds_studio_calendar");
    if (!a.p_posts) return { data: { posts, version } };
    assert.equal(a.p_version, version);
    posts = a.p_posts;
    return { data: { version: ++version } };
  };
  const a = approval(sample("social"));
  const saved = await api.approveOptimization(a);
  assert.equal(saved.version, 4);
  assert.notDeepEqual(posts, calendar);
  const undo = {
    ...a,
    edit: { slot: a.edit.slot, text: a.before },
    before: a.edit.text,
    version: saved.version,
  };
  assert.ok((await api.approveOptimization({ ...undo, version: 2 })).error);
  assert.equal((await api.approveOptimization(undo)).version, 5);
  assert.deepEqual(posts, calendar);
  assert.equal(saved.revision, 15);
});
test("stock is rechecked after AI returns and the response stays private", async () => {
  let checks = 0;
  const { api, calls } = actions({
    suggestCopy: async () => ({ description: "Rewritten text for review." }),
    builderRows: async () =>
      ++checks === 1
        ? [{ status: { eligible: true }, offer: item, row: { product_id: id } }]
        : [],
  });
  assert.ok((await api.generateOptimization(sample().target, 0, 0)).error);
  assert.equal(checks, 2);
  assert.equal(calls.length, 0);
});
