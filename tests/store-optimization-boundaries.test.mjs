/**
 * Cross-module regression checks. Run from octopusb2b-customer with Node 24:
 * node --test tests/store-optimization-boundaries.test.mjs
 * No credentials, database, model calls, checkout or HTTP traffic.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { AsyncLocalStorage } from "node:async_hooks";

const root = resolve(import.meta.dirname, "..");
const source = (path) => pathToFileURL(resolve(root, "src", path)).href;
const context = new AsyncLocalStorage();
const key = Symbol.for("octo.test.customerContext");
globalThis[key] = () => context.getStore();
const doubles = new Map([
  ["server-only", ""],
  ["@/lib/viewer", "export const getViewer = () => fixture().viewer"],
  [
    "@/components/catalogue/HqFacts",
    "export const productStock = (ids) => fixture().stockFor(ids)",
  ],
  [
    "./content-actions",
    `
    export const suggestCopy = (...args) => fixture().suggest(...args);
    export const requestSeries = (...args) => fixture().generator?.("series", args) ?? unexpected();
    export const requestSearchText = (...args) => fixture().generator?.("search", args) ?? unexpected();`,
  ],
  [
    "./hosted-actions",
    'export const suggestDesign = (...args) => fixture().generator?.("intro", args) ?? unexpected();',
  ],
]);
const hooks = registerHooks({
  resolve(specifier, ctx, next) {
    if (!ctx.parentURL?.startsWith(source("") + "/"))
      return next(specifier, ctx);
    if (specifier === "./history/actions") {
      return {
        shortCircuit: true,
        url: source("app/dropship/store-builder/history/actions.ts"),
      };
    }
    if (doubles.has(specifier)) {
      const code = `
        const fixture = globalThis[Symbol.for("octo.test.customerContext")];
        const unexpected = () => { fixture().unexpected.push("external"); throw Error("Unexpected service"); };
        ${doubles.get(specifier)}`;
      return {
        shortCircuit: true,
        url: "data:text/javascript," + encodeURIComponent(code),
      };
    }
    if (specifier.startsWith("@/lib/")) {
      return { shortCircuit: true, url: source(specifier.slice(2) + ".ts") };
    }
    if (!specifier.startsWith("./") || !specifier.endsWith(".ts"))
      throw Error("Unexpected import: " + specifier);
    return next(specifier, ctx);
  },
});
const {
  previewOptimization,
  approveOptimization,
  generateOptimization,
  rollbackOptimization,
} = await import(source("app/dropship/store-builder/optimization-actions.ts"));
const { readDraft } = await import(source("lib/store-builder.ts"));
const { themes, defaults } = await import(source("lib/store-design.ts"));
const { freshContent } = await import(source("lib/studio-content.ts"));
const { readHostedStore } = await import(source("lib/hosted-store.ts"));
const { previous } = await import(source("lib/optimization-edit.ts"));
const { searchUrls, xmlForStore } = await import(source("lib/store-seo.ts"));
const { schedule, starterSeries } = await import(
  source("lib/promotion-calendar.ts")
);
const { designHistory } = await import(
  source("app/dropship/store-builder/history/actions.ts")
);
const { previewVersion, changes } = await import(
  source("lib/store-versions.ts")
);
hooks.deregister();

function product(n, title) {
  const id = "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const image =
    "https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/" +
    n +
    ".png";
  return {
    id,
    title,
    image,
    goods: 300,
    minQty: 1,
    description: "Original " + title,
    builder: {
      product_id: id,
      stock_status: "in_stock",
      processing_cents: 20,
      images: [image],
      category: "Kitchen",
    },
  };
}
const [first, second, other] = [
  product(1, "Soap tray"),
  product(2, "Dish brush"),
  product(3, "Spare box"),
];
const copy = "Use the brush to clean your dishes.";
function setup() {
  const draft = readDraft({
    name: "Kitchen goods",
    headline: "Daily tools",
    email: "demo@example.test",
    returns: "Contact us.",
    country: "GB",
    theme: "sea",
    design: defaults(themes[0]),
    studio: freshContent(),
    productIds: [first.id, second.id],
    prices: { [first.id]: 1599, [second.id]: 2099 },
  });
  draft.studio.copy[first.id] = "Keep this text unchanged.";
  const state = {
    viewer: { user: { id: "user" }, orgIds: ["company"] },
    target: {
      scope: "user:company",
      revision: 9,
      tactic: "scan",
      season: "New Year",
      title: second.title,
    },
    saved: {
      can_edit: true,
      revision: 9,
      draft,
      my_products: structuredClone([other, second, first]),
      published: {
        ...structuredClone(draft),
        checkoutEnabled: false,
        products: [first, second].map((p, i) => ({
          ...structuredClone(p),
          index: i + 1,
          available: true,
          priceCents: draft.prices[p.id],
        })),
      },
    },
    stock: new Map(
      [first, second, other].map((p) => [
        p.id,
        { ready_to_ship: true, qc_passed: true, own_units: 3 },
      ]),
    ),
    calendar: schedule("2026-12-27", 7, starterSeries("New Year", second)),
    calendarVersion: 3,
    history: [],
    labels: { 9: "Before AI edit" },
    listings: 0,
    remember() {
      this.history.push({
        revision: this.saved.revision,
        at: "2026-12-28T01:00:00Z",
        snapshot: structuredClone(this.saved.draft),
      });
    },
    writes: [],
    stockReads: [],
    unexpected: [],
    ai: [],
    stockFor(ids) {
      this.stockReads.push(ids);
      return new Map(ids.map((id) => [id, this.stock.get(id)]));
    },
    suggest(id, tone) {
      this.ai.push([id, tone]);
      this.duringAI?.();
      return { description: copy };
    },
  };
  state.viewer.supabase = {
    async rpc(name, args) {
      if (name === "ds_store_get")
        return { data: structuredClone(state.saved) };
      if (name === "ds_studio_calendar" && args.p_posts === null)
        return {
          data: {
            posts: structuredClone(state.calendar),
            version: state.calendarVersion,
          },
        };
      if (name === "ds_studio_version_action" && args.p_op === "list") {
        state.onList?.(++state.listings);
        return {
          data: structuredClone({
            revision: state.saved.revision,
            versions: state.history,
            names: state.labels,
            at: "2026-12-28T02:00:00Z",
          }),
        };
      }
      state.writes.push([name, structuredClone(args)]);
      if (name === "ds_studio_version_action" && args.p_op === "restore") {
        const old = state.history.find((v) => v.revision === args.p_target);
        if (
          !old ||
          state.saved.revision !== args.p_expected ||
          (state.labels[args.p_target] || null) !== args.p_previous_label
        )
          return { error: { message: "Version conflict" } };
        state.remember();
        // The restored fields are private design fields only.
        for (const key of ["name", "headline", "theme", "studio", "design"])
          state.saved.draft[key] = structuredClone(old.snapshot[key]);
        const revision = ++state.saved.revision;
        if (state.lostRestore) throw Error("Response lost after restore");
        return { data: { revision } };
      }
      if (name === "ds_store_save") {
        if (args.p_revision !== state.saved.revision)
          return { error: "conflict" };
        state.remember();
        state.saved.draft = structuredClone(args.p_draft);
        const revision = ++state.saved.revision;
        if (state.lostResponse) throw Error("Response lost after commit");
        return { data: { revision } };
      }
      if (name === "ds_studio_calendar") {
        if (args.p_version !== state.calendarVersion)
          return { error: { message: "Calendar version conflict" } };
        state.calendar = structuredClone(args.p_posts);
        return { data: { version: ++state.calendarVersion } };
      }
      state.unexpected.push(name);
      throw Error("Unexpected RPC");
    },
  };
  return state;
}
function check(name, body) {
  test(name, async () => {
    const state = setup();
    await context.run(state, async () => {
      await body(state);
      assert.deepEqual(state.unexpected, []);
      assert.ok(state.stockReads.every((ids) => !ids.includes(other.id)));
    });
  });
}
async function approval(s, slot = 0, text = copy) {
  const { snapshot: v, error } = await previewOptimization(s.target);
  assert.ok(v, error);
  assert.equal(v.item.id, second.id);
  return structuredClone({
    approved: true,
    target: v.target,
    item: v.item,
    version: v.version,
    before: previous(v, slot),
    edit: { slot, text },
  });
}

check(
  "An ordered pair of selected items survives a reordered feed, draft-only edit and replay",
  async (s) => {
    const prior = structuredClone(s.saved.draft);
    const published = structuredClone(s.saved.published);
    const generated = await generateOptimization(s.target, 0, 0);
    assert.equal(generated.text, copy);
    assert.deepEqual(s.ai, [[second.id, "Simple"]]);
    const a = await approval(s);
    assert.deepEqual(s.writes, []);
    assert.ok(s.stockReads.length >= 3);
    for (const ids of s.stockReads)
      assert.deepEqual([...ids].sort(), [first.id, second.id]);
    const result = await approveOptimization({
      ...a,
      checkoutEnabled: true,
      productIds: [other.id],
    });
    assert.equal(result.revision, 10);
    const expected = structuredClone(prior);
    expected.studio.copy[second.id] = copy;
    assert.deepEqual(result.draft, expected);
    assert.ok((await approveOptimization(a)).error);
    assert.deepEqual(s.writes, [
      ["ds_store_save", { p_revision: 9, p_draft: expected }],
    ]);
    assert.deepEqual(s.saved.published, published);
    const projected = readHostedStore(s.saved.published);
    assert.equal(projected.checkoutEnabled, false);
    assert.deepEqual(
      projected.products.map((p) => p.title),
      [first.title, second.title],
    );
    assert.equal(projected.products[1].description, second.description);
    for (const p of projected.products) {
      assert.ok(!("id" in p || "goods" in p || "builder" in p));
    }
  },
);
for (const [name, change] of [
  ["empty My Products list", (s) => (s.saved.my_products = [])],
  ["missing My Products list", (s) => delete s.saved.my_products],
  [
    "mismatched dropship row identity",
    (s) => (s.saved.my_products[1].builder.product_id = other.id),
  ],
  ["unselected second item", (s) => s.saved.my_products.splice(1, 1)],
  ["unselected first item", (s) => s.saved.my_products.splice(2, 1)],
  [
    "QC revoked for a companion item",
    (s) => (s.stock.get(first.id).qc_passed = false),
  ],
  ["on-hand count reaches zero", (s) => (s.stock.get(second.id).own_units = 0)],
  ["missing stock result", (s) => s.stock.delete(first.id)],
  ["multi-unit MOQ", (s) => (s.saved.my_products[1].builder.min_order_qty = 2)],
  [
    "non-dropship media",
    (s) =>
      (s.saved.my_products[1].image = second.image.replace(
        "dropship-media",
        "sourcing",
      )),
  ],
  [
    "changed warehouse photo",
    (s) => (s.saved.my_products[1].builder.images = [other.image]),
  ],
  ["multiple company memberships", (s) => s.viewer.orgIds.push("other")],
  ["company switch", (s) => (s.viewer.orgIds = ["other"])],
  [
    "second published listing with same title",
    (s) => (s.saved.published.products[0].title = second.title),
  ],
  [
    "stale published item identity",
    (s) => (s.saved.published.products[1].id = other.id),
  ],
]) {
  check(
    name + " blocks preview, AI request and previously reviewed save",
    async (s) => {
      const a = await approval(s);
      change(s);
      assert.ok((await previewOptimization(s.target)).error);
      assert.ok((await generateOptimization(s.target, 0, 0)).error);
      assert.ok((await approveOptimization(a)).error);
      assert.deepEqual(s.ai, []);
      assert.deepEqual(s.writes, []);
    },
  );
}
for (const [name, change] of [
  [
    "another selected item sells out",
    (s) => (s.stock.get(first.id).own_units = 0),
  ],
  ["company changes", (s) => (s.viewer.orgIds = ["other"])],
  ["store revision advances", (s) => s.saved.revision++],
  [
    "selected item copy changes",
    (s) => (s.saved.my_products[1].description = "New description"),
  ],
]) {
  check(
    "AI response discarded when " + name + " during generation",
    async (s) => {
      s.duringAI = () => change(s);
      assert.ok((await generateOptimization(s.target, 0, 0)).error);
      assert.deepEqual(s.ai, [[second.id, "Simple"]]);
      assert.deepEqual(s.writes, []);
    },
  );
}
check(
  "Unconfirmed save followed by resubmission never sends a second write after revision advances",
  async (s) => {
    const a = await approval(s);
    s.lostResponse = true;
    assert.ok((await approveOptimization(a)).error);
    assert.equal(s.saved.revision, 10);
    assert.ok((await approveOptimization(a)).error);
    assert.equal(s.writes.length, 1);
    assert.equal(s.writes[0][0], "ds_store_save");
  },
);
check(
  "Caption approval is scoped to one product and one calendar version, with no draft or public mutation",
  async (s) => {
    s.target.tactic = "social";
    const before = structuredClone(s.saved);
    const expected = structuredClone(s.calendar);
    const a = await approval(s, 1);
    expected[1].caption = copy;
    assert.equal((await approveOptimization(a)).version, 4);
    assert.ok((await approveOptimization(a)).error);
    assert.deepEqual(s.saved, before);
    assert.deepEqual(s.writes, [
      [
        "ds_studio_calendar",
        {
          p_product: second.id,
          p_season: "New Year",
          p_version: 3,
          p_posts: expected,
        },
      ],
    ]);
  },
);
check(
  "A third eligible product outside the saved pair cannot become an edit target through analytics",
  async (s) => {
    s.target.title = other.title;
    s.saved.published.products.push({
      ...other,
      index: 3,
      available: true,
      priceCents: 1099,
    });
    assert.ok((await previewOptimization(s.target)).error);
    assert.ok((await generateOptimization(s.target, 0, 0)).error);
    assert.deepEqual(s.ai, []);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Public projection requires explicit boolean false for checkout",
  async (s) => {
    for (const value of [true, 1, 0, "false", "true", null, undefined]) {
      assert.equal(
        readHostedStore({ ...s.saved.published, checkoutEnabled: value }),
        null,
      );
    }
    assert.equal(readHostedStore(s.saved.published).checkoutEnabled, false);
  },
);

async function saveDraft(s) {
  const a = await approval(s);
  const saved = await approveOptimization(a);
  assert.equal(saved.revision, 10);
  assert.equal(saved.version, 0);
  assert.equal(s.writes.length, 1);
  assert.equal(s.writes[0][0], "ds_store_save");
}

check(
  "A reversible product edit produces two checkout-off history previews and one exact restore",
  async (s) => {
    const original = structuredClone(s.saved);
    const calendar = structuredClone(s.calendar);
    await saveDraft(s);
    const { data, error } = await designHistory();
    assert.ok(data, error);
    const prior = data.past[0];
    assert.deepEqual(changes(prior, data.current), ["Product descriptions"]);
    const before = previewVersion(data, prior);
    const after = previewVersion(data, data.current);
    assert.equal(before.products[1].description, second.description);
    assert.equal(after.products[1].description, copy);
    assert.deepEqual(before.products[0], after.products[0]);
    for (const projection of [before, after]) {
      assert.equal(projection.checkoutEnabled, false);
      assert.deepEqual(
        projection.products.map((p) => p.priceCents),
        [1599, 2099],
      );
      assert.ok(projection.products.every((p) => !("id" in p || "goods" in p)));
    }
    const restored = await rollbackOptimization(s.target, true);
    assert.equal(restored.revision, 11);
    assert.deepEqual(restored.draft, original.draft);
    assert.deepEqual(s.saved, { ...original, revision: 11 });
    assert.deepEqual(s.calendar, calendar);
    assert.equal(s.calendarVersion, 3);
    assert.ok((await rollbackOptimization(s.target, true)).error);
    assert.deepEqual(s.writes.slice(1), [
      [
        "ds_studio_version_action",
        {
          p_op: "restore",
          p_expected: 10,
          p_target: 9,
          p_label: null,
          p_previous_label: "Before AI edit",
        },
      ],
    ]);
  },
);

for (const [reason, adjust] of [
  ["approval revoked", (s) => (s.saved.can_edit = false)],
  ["session expired", (s) => (s.viewer.user = null)],
  ["merchant changed", (s) => (s.viewer.orgIds = ["other"])],
  ["history missing", (s) => (s.history = [])],
  ["newer draft", (s) => s.saved.revision++],
  ["deselected item", (s) => s.saved.my_products.splice(1, 1)],
  ["companion item out of stock", (s) => s.stock.delete(first.id)],
  ["corrupt saved version", (s) => (s.history[0].at = "invalid")],
  [
    "no content difference",
    (s) => (s.history[0].snapshot = structuredClone(s.saved.draft)),
  ],
  [
    "label changes during review",
    (s) =>
      (s.onList = (n) => {
        if (n === 2) s.labels[9] = "Renamed";
      }),
  ],
  [
    "draft advances during review",
    (s) =>
      (s.onList = (n) => {
        if (n === 2) s.saved.revision++;
      }),
  ],
  [
    "access removed between history reads",
    (s) =>
      (s.onList = (n) => {
        if (n === 1) s.saved.can_edit = false;
      }),
  ],
]) {
  check("Draft undo stops before restore when " + reason, async (s) => {
    await saveDraft(s);
    adjust(s);
    assert.ok((await rollbackOptimization(s.target, true)).error);
    assert.equal(s.writes.length, 1);
  });
}
check(
  "A restore requires explicit confirmation and never accepts a campaign target",
  async (s) => {
    await saveDraft(s);
    for (const confirmation of [false, null, "true", 1]) {
      assert.ok((await rollbackOptimization(s.target, confirmation)).error);
    }
    assert.ok(
      (await rollbackOptimization({ ...s.target, tactic: "social" }, true))
        .error,
    );
    assert.equal(s.listings, 0);
    assert.equal(s.writes.length, 1);
  },
);
check(
  "A lost restore response cannot replay the already completed version change",
  async (s) => {
    await saveDraft(s);
    s.lostRestore = true;
    assert.ok((await rollbackOptimization(s.target, true)).error);
    assert.equal(s.saved.revision, 11);
    s.lostRestore = false;
    assert.ok((await rollbackOptimization(s.target, true)).error);
    assert.equal(s.writes.length, 2);
  },
);

async function captionRoundTrip(s, slot) {
  s.target.tactic = "social";
  const a = await approval(s, slot);
  const saved = await approveOptimization(a);
  assert.equal(saved.version, 4);
  assert.equal(saved.revision, 9);
  return {
    ...a,
    version: saved.version,
    before: a.edit.text,
    edit: { slot, text: a.before },
  };
}
for (const slot of [1, 2, 3]) {
  check(
    "Caption undo for slot " +
      slot +
      " advances the calendar only, preserves dates and cannot replay",
    async (s) => {
      const store = structuredClone(s.saved),
        calendar = structuredClone(s.calendar);
      const undo = await captionRoundTrip(s, slot);
      assert.equal(s.calendar[slot].caption, copy);
      const result = await approveOptimization(undo);
      assert.equal(result.version, 5);
      assert.equal(result.revision, 9);
      assert.deepEqual(s.calendar, calendar);
      assert.deepEqual(s.saved, store);
      assert.ok((await approveOptimization(undo)).error);
      assert.equal(s.writes.length, 2);
      assert.deepEqual(
        s.writes.map(([name, args]) => [
          name,
          args.p_product,
          args.p_season,
          args.p_version,
        ]),
        [
          ["ds_studio_calendar", second.id, "New Year", 3],
          ["ds_studio_calendar", second.id, "New Year", 4],
        ],
      );
    },
  );
}
for (const [reason, adjust] of [
  ["a newer calendar revision", (s) => s.calendarVersion++],
  ["a newer draft revision", (s) => s.saved.revision++],
  [
    "another change to this caption",
    (s) => (s.calendar[1].caption = "Another edit."),
  ],
  ["a missing post", (s) => s.calendar.pop()],
  [
    "a duplicate calendar date",
    (s) => (s.calendar[1].date = s.calendar[0].date),
  ],
  ["loss of edit rights", (s) => (s.saved.can_edit = false)],
  ["a company switch", (s) => (s.viewer.orgIds = ["other"])],
  ["stock withdrawal", (s) => s.stock.delete(second.id)],
]) {
  check(
    "Caption undo rejects " + reason + " without overwriting the current state",
    async (s) => {
      const undo = await captionRoundTrip(s, 1);
      adjust(s);
      const saved = structuredClone(s.saved),
        calendar = structuredClone(s.calendar);
      assert.ok((await approveOptimization(undo)).error);
      assert.deepEqual(s.saved, saved);
      assert.deepEqual(s.calendar, calendar);
      assert.equal(s.writes.length, 1);
    },
  );
}

// Simulate two open browser tabs, both holding the same version. The in-memory
// RPC enforces compare-and-swap, and the real actions must handle its conflict.
for (const tactic of ["scan", "social"]) {
  check(tactic + " concurrent saves report one success and one conflict", async (s) => {
    const social = tactic === "social";
    const slot = social ? 1 : 0;
    s.target.tactic = tactic;
    const left = await approval(s, slot);
    const right = await approval(s, slot, "A brush for everyday dishes.");
    const results = await Promise.all([left, right].map(approveOptimization));
    const winner = results.findIndex((result) => !result.error);
    assert.notEqual(winner, -1);
    assert.ok(results[1 - winner].error);
    const accepted = [left, right][winner].edit.text;
    assert.equal(s.writes.length, 2);
    assert.equal(s.calendarVersion, social ? 4 : 3);
    assert.equal(s.saved.revision, social ? 9 : 10);
    assert.equal(s.history.length, social ? 0 : 1);
    const expectedName = social ? "ds_studio_calendar" : "ds_store_save";
    for (const [name, args] of s.writes) {
      assert.equal(name, expectedName);
      assert.equal(social ? args.p_version : args.p_revision, social ? 3 : 9);
    }
    const persisted = social
      ? s.calendar[slot].caption
      : s.saved.draft.studio.copy[second.id];
    assert.equal(persisted, accepted);
    assert.equal(s.saved.published.checkoutEnabled, false);
  });
}

for (const tactic of ["scan", "social"]) {
  check(tactic + " simultaneous merchants with identical products cannot reuse each other's approval", async (s) => {
    const peer = setup();
    peer.viewer.orgIds = ["second-company"];
    peer.target.scope = "user:second-company";
    s.target.tactic = peer.target.tactic = tactic;
    const slot = tactic === "social" ? 2 : 0;
    const inside = (state, fn) => context.run(state, fn);
    const [a, b] = await Promise.all([
      inside(s, () => approval(s, slot)),
      inside(peer, () => approval(peer, slot, "A small brush for plates.")),
    ]);
    const apply = (state, input) => inside(state, () => approveOptimization(input));
    const foreign = await Promise.all([apply(s, b), apply(peer, a)]);
    assert.ok(foreign.every((r) => r.error));
    assert.deepEqual([s.writes, peer.writes], [[], []]);
    const own = await Promise.all([apply(s, a), apply(peer, b)]);
    assert.ok(own.every((r) => !r.error));
    for (const [state, expected] of [[s, a], [peer, b]]) {
      const text = slot
        ? state.calendar[slot].caption
        : state.saved.draft.studio.copy[second.id];
      assert.equal(text, expected.edit.text);
      assert.equal(state.writes.length, 1);
      assert.deepEqual(state.unexpected, []);
      assert.equal(state.saved.published.checkoutEnabled, false);
    }
  });
}

// Each experiment starts from a distinct copy. Require exact preservation of
// non-target fields, including existing product SEO, groups, promos and prices.
const designCases = [
  ["intro", (draft) => { draft.design.intro = copy; }],
  ["use", (draft) => { draft.studio.copy[second.id] = copy; }],
  ["scan", (draft) => { draft.studio.copy[second.id] = copy; }],
  ["search", (draft) => { draft.studio.productSeo[second.id].description = copy; }],
  ["order", (draft) => {
    draft.studio.order = ["hero", "banner", "story", "products", "collections"];
  }],
];
for (const [tactic, applyExpected] of designCases) {
  test(tactic + " changes exactly one field across all store presets, then restores", async () => {
    assert.ok(themes.length >= 50);
    assert.equal(new Set(themes.map((theme) => theme.id)).size, themes.length);
    for (const theme of themes) {
      const s = setup();
      await context.run(s, async () => {
        s.target.tactic = tactic;
        const draft = s.saved.draft;
        draft.design = { ...defaults(theme), mark: "HQ", intro: "Tools for everyday tasks." };
        draft.studio.groups = [{title:"Kitchen", ids:[second.id, first.id]}];
        draft.studio.promo = {
          product:first.id, style:"spotlight", heading:"Everyday tools", label:"Featured",
        };
        draft.studio.productSeo = {
          [first.id]: {title:"Tray",description:"Original tray snippet."},
          [second.id]: {title:"Brush",description:"Original brush snippet."},
        };
        const original = readDraft(structuredClone(draft));
        const before = structuredClone(s.saved.published);
        const a = await approval(s, 0, tactic === "order" ? "" : copy);
        const updated = await approveOptimization(a);
        assert.equal(updated.revision, 10, theme.id);
        const expected = structuredClone(original);
        applyExpected(expected);
        assert.deepEqual(updated.draft, expected, theme.id);
        const { data } = await designHistory();
        const projected = previewVersion(data, data.current);
        assert.equal(projected.checkoutEnabled, false, theme.id);
        assert.equal(projected.studio.promo.slot, 1);
        assert.equal(projected.studio.searchable, false);
        assert.equal(projected.design.preset, theme.id);
        assert.deepEqual(projected.products.map((p) => p.priceCents), [1599, 2099]);
        assert.equal(projected.products[1].seo.title, "Brush");
        assert.deepEqual((await rollbackOptimization(s.target, true)).draft, original, theme.id);
        assert.deepEqual(s.saved.published, before);
        assert.deepEqual(s.writes.map(([name]) => name), ["ds_store_save", "ds_studio_version_action"]);
        assert.deepEqual(s.unexpected, []);
      });
    }
  });
}

for (const tactic of ["scan", "social", "search", "intro", "use"]) {
  check(tactic + " rejects transactional instructions and leaves the private and public state unchanged", async (s) => {
    s.target.tactic = tactic;
    const a = await approval(s, tactic === "social" ? 1 : 0);
    const before = structuredClone(s.saved);
    const posts = structuredClone(s.calendar);
    for (const text of [
      "Buy now", "Proceed to CHECKOUT", "Payment available",
      "https://example.test", "Supplier deal", "Free shipping",
      "Now £29", "Contact us at help@example.test",
    ]) {
      const result = await approveOptimization({...a, edit:{...a.edit, text}});
      assert.ok(result.error, text);
    }
    assert.deepEqual(s.saved, before);
    assert.deepEqual(s.calendar, posts);
    assert.deepEqual(s.writes, []);
  });
}

// The simulated server has already committed when the reply is disrupted.
// A stale approval must never overwrite the recovered revision.
for (const [label, disrupt] of [
  ["missing acknowledgement", () => ({ data: null })],
  ["stale acknowledgement", () => ({ data: { revision: 9, version: 3 } })],
  ["unexpected revision jump", () => ({ data: { revision: 13, version: 8 } })],
  [
    "transaction error alongside data",
    (result) => ({ ...result, error: { message: "Internal service detail" } }),
  ],
]) {
  for (const tactic of ["scan", "social"]) {
    check(tactic + " recovers by reloading after " + label, async (s) => {
      const caption = tactic === "social";
      s.target.tactic = tactic;
      const a = await approval(s, caption ? 1 : 0);
      const publicBefore = structuredClone(s.saved.published);
      const real = s.viewer.supabase.rpc;
      const operation = caption ? "ds_studio_calendar" : "ds_store_save";
      s.viewer.supabase.rpc = async (name, args) => {
        const result = await real(name, args);
        return name === operation && (!caption || args.p_posts)
          ? disrupt(result)
          : result;
      };
      const uncertain = await approveOptimization(a);
      assert.deepEqual(Object.keys(uncertain), ["error"]);
      assert.doesNotMatch(uncertain.error, /Internal service detail/);
      assert.equal(s.writes.length, 1);
      s.viewer.supabase.rpc = real;
      assert.ok((await approveOptimization(a)).error);
      const { snapshot } = await previewOptimization({
        ...s.target,
        revision: caption ? 9 : 10,
      });
      assert.equal(previous(snapshot, caption ? 1 : 0), copy);
      assert.equal(snapshot.version, caption ? 4 : 0);
      assert.equal(snapshot.target.revision, caption ? 9 : 10);
      assert.equal(s.writes.length, 1);
      assert.deepEqual(s.saved.published, publicBefore);
      assert.equal(readHostedStore(s.saved.published).checkoutEnabled, false);
    });
  }
}

check(
  "A completed private restore with an unavailable read-back is discoverable without a second restore",
  async (s) => {
    const original = structuredClone(s.saved);
    await saveDraft(s);
    const real = s.viewer.supabase.rpc;
    let restored = false;
    s.viewer.supabase.rpc = async (name, args) => {
      if (restored && name === "ds_store_get")
        throw Error("Read-back temporarily unavailable");
      const result = await real(name, args);
      if (name === "ds_studio_version_action" && args.p_op === "restore")
        restored = true;
      return result;
    };
    const result = await rollbackOptimization(s.target, true);
    assert.ok(result.error);
    assert.equal(restored, true);
    s.viewer.supabase.rpc = real;
    const { snapshot } = await previewOptimization({
      ...s.target,
      revision: 11,
    });
    assert.deepEqual(snapshot.draft, original.draft);
    assert.ok((await rollbackOptimization(s.target, true)).error);
    assert.deepEqual(
      s.writes.map(([name]) => name),
      ["ds_store_save", "ds_studio_version_action"],
    );
    assert.deepEqual(s.saved.published, original.published);
  },
);

check(
  "Opening an older design filters removed products and uses the current retail, contact, country and checkout boundary",
  async (s) => {
    await saveDraft(s);
    s.saved.my_products = s.saved.my_products.filter((p) => p.id !== other.id);
    const old = s.history[0].snapshot;
    old.productIds = [other.id, first.id, second.id];
    old.prices = { [other.id]: 5100, [second.id]: 999 };
    old.paymentAccount = "historical-account";
    old.checkoutEnabled = true;
    old.email = "stale@example.test";
    old.country = "AU";
    old.studio.copy[other.id] = "Retired copy";
    old.studio.productSeo = {
      [other.id]: { title: "Retired title", description: "Retired metadata" },
    };
    old.studio.groups = [{ title: "Daily", ids: [other.id, second.id] }];
    old.studio.promo = {
      style: "spotlight",
      label: "Retired",
      heading: "Retired promo",
      product: other.id,
    };
    const { data } = await designHistory();
    const preview = previewVersion(data, data.past[0]);
    assert.equal(preview.checkoutEnabled, false);
    assert.equal(preview.country, "GB");
    assert.equal(preview.email, s.saved.draft.email);
    assert.deepEqual(
      preview.products.map((p) => [p.title, p.priceCents, p.collections]),
      [
        [first.title, 1599, []],
        [second.title, 2099, ["Daily"]],
      ],
    );
    assert.equal(preview.studio.promo, undefined);
    assert.ok(!JSON.stringify(preview).includes(other.id));
    assert.doesNotMatch(
      JSON.stringify(preview),
      /historical-account|stale@example|Retired/,
    );
    assert.equal(s.writes.length, 1);
  },
);

for (const [label, change] of [
  ["duplicate selected IDs", (s) => s.saved.draft.productIds.push(first.id)],
  [
    "missing current retail price",
    (s) => delete s.saved.draft.prices[second.id],
  ],
  [
    "invalid historical design",
    (s) => (s.history[0].snapshot.design.columns = 1),
  ],
  [
    "invalid historical content",
    (s) => (s.history[0].snapshot.studio.order = ["products", "products"]),
  ],
]) {
  check("Recovery with " + label + " cannot submit a restore", async (s) => {
    await saveDraft(s);
    change(s);
    const current = structuredClone(s.saved);
    assert.ok((await designHistory()).error);
    assert.ok((await rollbackOptimization(s.target, true)).error);
    assert.deepEqual(s.saved, current);
    assert.equal(s.writes.length, 1);
  });
}

const handle = "10000000-0000-4000-8000-000000000017";
check(
  "Editing and restoring private SEO does not opt an unpublished search setting into the public sitemap",
  async (s) => {
    s.target.tactic = "search";
    const published = structuredClone(s.saved.published);
    const sitemap = () =>
      xmlForStore(handle, readHostedStore(s.saved.published));
    const original = sitemap();
    assert.doesNotMatch(original, /<loc>/);
    await saveDraft(s);
    assert.equal(s.saved.draft.studio.productSeo[second.id].description, copy);
    assert.equal(sitemap(), original);
    assert.equal((await rollbackOptimization(s.target, true)).revision, 11);
    assert.equal(sitemap(), original);
    assert.deepEqual(s.saved.published, published);
  },
);

check(
  "Search discovery requires checkout off, explicit search opt-in and an available product with a photo",
  async (s) => {
    const shop = readHostedStore(s.saved.published);
    assert.deepEqual(searchUrls(handle, shop), []);
    shop.studio.searchable = true;
    shop.products[0].available = false;
    const urls = searchUrls(handle, shop);
    assert.deepEqual(
      urls.map((u) => new URL(u).pathname),
      ["/s/" + handle, "/s/" + handle + "/p/2"],
    );
    for (const checkoutEnabled of [true, "false", 0, null, undefined]) {
      assert.deepEqual(searchUrls(handle, { ...shop, checkoutEnabled }), []);
      assert.doesNotMatch(
        xmlForStore(handle, { ...shop, checkoutEnabled }),
        /<loc>/,
      );
    }
    shop.products[1].image = null;
    assert.deepEqual(searchUrls(handle, shop), []);
    assert.deepEqual(s.writes, []);
  },
);

// M4. A review is tied to the merchant, current data and exact private version.
// The same visible content may reappear after undo. This does not revive an old approval.
const allTactics = [...designCases.map(([tactic]) => tactic), "social"];
async function proposal(s, tactic) {
  s.target.tactic = tactic;
  return approval(
    s,
    tactic === "social" ? 1 : 0,
    tactic === "order" ? "" : copy,
  );
}
function assertPrivateOnly(s, published) {
  assert.deepEqual(s.saved.published, published);
  const storefront = readHostedStore(s.saved.published);
  assert.equal(storefront.checkoutEnabled, false);
  assert.deepEqual(
    storefront.products.map((p) => p.title),
    [first.title, second.title],
  );
  assert.deepEqual(s.saved.draft.productIds, [first.id, second.id]);
  assert.deepEqual(s.saved.draft.prices, {
    [first.id]: 1599,
    [second.id]: 2099,
  });
}

for (const tactic of allTactics) {
  check(
    tactic +
      " requires explicit approval and the exact reviewed values before writing",
    async (s) => {
      const a = await proposal(s, tactic);
      const prior = structuredClone(s.saved);
      const calendar = structuredClone(s.calendar);
      const invalid = [
        ...[undefined, false, 1, "true", null].map((approved) => ({
          ...a,
          approved,
        })),
        { ...a, version: String(a.version) },
        { ...a, before: a.before + " changed" },
        { ...a, item: { ...a.item, id: other.id } },
        { ...a, item: { ...a.item, priceCents: a.item.priceCents + 1 } },
        { ...a, target: { ...a.target, revision: String(a.target.revision) } },
        { ...a, edit: { ...a.edit, slot: String(a.edit.slot) } },
      ];
      for (const candidate of invalid) {
        const response = await approveOptimization(candidate);
        assert.ok(response.error);
        assert.equal(response.draft, undefined);
      }
      assert.deepEqual(s.saved, prior);
      assert.deepEqual(s.calendar, calendar);
      assert.deepEqual(s.writes, []);
      const valid = await approveOptimization(a);
      assert.ok(!valid.error);
      assert.equal(s.writes.length, 1);
      assertPrivateOnly(s, prior.published);
    },
  );

  check(
    tactic +
      " returns to the original content after undo but requires fresh approval to reapply",
    async (s) => {
      const a = await proposal(s, tactic);
      const prior = structuredClone(s.saved);
      const calendar = structuredClone(s.calendar);
      const saved = await approveOptimization(a);
      const social = tactic === "social";
      assert.equal(saved.revision, social ? 9 : 10);
      const undo = social
        ? await approveOptimization({
            ...a,
            version: saved.version,
            before: a.edit.text,
            edit: { slot: a.edit.slot, text: a.before },
          })
        : await rollbackOptimization(a.target, true);
      assert.equal(undo.revision, social ? 9 : 11);
      assert.equal(undo.version, social ? 5 : 0);
      assert.deepEqual(undo.draft, prior.draft);
      assert.deepEqual(s.calendar, calendar);
      assert.ok((await approveOptimization(a)).error);
      assert.equal(s.writes.length, 2);
      s.target.revision = undo.revision;
      const rechecked = await proposal(s, tactic);
      assert.equal(rechecked.before, a.before);
      assert.equal(rechecked.version, undo.version);
      const result = await approveOptimization(rechecked);
      assert.equal(result.revision, social ? 9 : 12);
      assert.equal(result.version, social ? 6 : 0);
      assert.equal(s.writes.length, 3);
      assertPrivateOnly(s, prior.published);
    },
  );
}

for (const [change, mutate] of [
  ["a corrected retail price", (s) => (s.saved.draft.prices[second.id] += 100)],
  [
    "an updated category",
    (s) => (s.saved.my_products[1].builder.category = "Cleaning"),
  ],
  [
    "a revised listing description",
    (s) => (s.saved.my_products[1].description = "New bristle design."),
  ],
  [
    "a new approved dropshipping photo",
    (s) => {
      const offer = s.saved.my_products[1];
      const photo = offer.image.replace("2.png", "updated-brush.png");
      offer.image = photo;
      offer.builder.images = [photo];
      s.saved.published.products[1].image = photo;
    },
  ],
  ["loss of edit rights", (s) => (s.saved.can_edit = false)],
  [
    "a different user in the same company",
    (s) => (s.viewer.user = { id: "colleague" }),
  ],
]) {
  check(
    "Pending draft and caption approvals both expire after " + change,
    async (s) => {
      const draft = await proposal(s, "scan");
      const caption = await proposal(s, "social");
      mutate(s);
      const current = structuredClone(s.saved);
      const calendar = structuredClone(s.calendar);
      for (const pending of [draft, caption]) {
        assert.ok((await approveOptimization(pending)).error);
      }
      assert.deepEqual(s.writes, []);
      assert.deepEqual(s.saved, current);
      assert.deepEqual(s.calendar, calendar);
      assert.equal(readHostedStore(s.saved.published).checkoutEnabled, false);
    },
  );
}

check(
  "A newer private calendar does not invalidate a pending website edit or rewind its caption on website undo",
  async (s) => {
    const draft = await proposal(s, "scan");
    const caption = await proposal(s, "social");
    const published = structuredClone(s.saved.published);
    const firstSave = await approveOptimization(caption);
    assert.equal(firstSave.version, 4);
    const calendar = structuredClone(s.calendar);
    const secondSave = await approveOptimization(draft);
    assert.equal(secondSave.revision, 10);
    const undo = await rollbackOptimization(draft.target, true);
    assert.equal(undo.revision, 11);
    assert.deepEqual(s.calendar, calendar);
    assert.equal(s.calendarVersion, 4);
    assert.equal(s.calendar[1].caption, copy);
    assert.deepEqual(
      s.writes.map(([name]) => name),
      ["ds_studio_calendar", "ds_store_save", "ds_studio_version_action"],
    );
    assertPrivateOnly(s, published);
  },
);

check(
  "A new website revision requires a fresh campaign review even after the website edit was undone",
  async (s) => {
    const caption = await proposal(s, "social");
    const draft = await proposal(s, "scan");
    const published = structuredClone(s.saved.published);
    const calendar = structuredClone(s.calendar);
    assert.equal((await approveOptimization(draft)).revision, 10);
    assert.ok((await approveOptimization(caption)).error);
    assert.equal((await rollbackOptimization(draft.target, true)).revision, 11);
    assert.ok((await approveOptimization(caption)).error);
    assert.equal(s.writes.length, 2);
    assert.deepEqual(s.calendar, calendar);
    s.target.revision = 11;
    const fresh = await proposal(s, "social");
    assert.equal(fresh.version, caption.version);
    assert.equal((await approveOptimization(fresh)).version, 4);
    assert.equal(s.calendar[1].caption, copy);
    assert.equal(s.writes.length, 3);
    assertPrivateOnly(s, published);
  },
);

// M5. Exercise the actual server action with all four content generators
// replaced at their service boundaries. Calls stop inside this process.
const generatedTactics = ["intro", "use", "scan", "search", "social"];
function installGenerators(s, tactic) {
  s.target.tactic = tactic;
  const requests = [];
  const series = starterSeries("New Year", second);
  series[2].caption = copy;
  const responses = {
    series: { series },
    search: {
      seo: {
        title: second.title,
        description: copy,
        keywords: ["brush", "dish", "kitchen"],
      },
    },
    intro: { ok: true, headline: copy },
    description: { description: copy },
  };
  s.generator = (kind, args) => {
    requests.push({ kind, args });
    s.duringAI?.();
    return responses[kind];
  };
  s.suggest = (...args) => s.generator("description", args);
  const slot = tactic === "social" ? 2 : 0;
  const version = tactic === "social" ? s.calendarVersion : 0;
  return {
    requests,
    responses,
    slot,
    version,
    run: () => generateOptimization(s.target, slot, version),
  };
}

for (const tactic of generatedTactics) {
  check(
    tactic +
      " generates a private suggestion with scoped inputs and no implicit save",
    async (s) => {
      const initial = structuredClone(s.saved);
      const calendar = structuredClone(s.calendar);
      const { run, requests, slot } = installGenerators(s, tactic);
      assert.deepEqual(await run(), { text: copy });
      assert.equal(requests.length, 1);
      const { kind, args } = requests[0];
      if (tactic === "social") {
        assert.equal(kind, "series");
        assert.deepEqual(args.slice(0, 5), [
          second.id,
          0,
          0,
          s.target.season,
          7,
        ]);
        assert.equal(typeof args[5], "string");
        assert.equal(args.length, 6);
      } else if (tactic === "intro") {
        assert.equal(kind, "intro");
        assert.deepEqual(args.slice(0, 2), [
          initial.draft.name,
          initial.draft.country,
        ]);
        assert.equal(typeof args[2], "string");
        assert.equal(args.length, 3);
      } else if (tactic === "search") {
        assert.deepEqual(requests, [{ kind: "search", args: [second.id] }]);
      } else {
        assert.deepEqual(requests, [
          {
            kind: "description",
            args: [second.id, tactic === "scan" ? "Simple" : "Practical"],
          },
        ]);
      }
      const serialized = JSON.stringify(requests);
      for (const privateValue of [
        initial.draft.email,
        initial.draft.returns,
        first.id,
        other.id,
        s.target.scope,
        "checkoutEnabled",
        "2099",
        "1599",
      ]) {
        assert.ok(!serialized.includes(privateValue), privateValue);
      }
      assert.deepEqual(s.writes, []);
      const a = await approval(s, slot, copy);
      assert.ok((await approveOptimization({ ...a, approved: false })).error);
      assert.deepEqual(s.saved, initial);
      assert.deepEqual(s.calendar, calendar);
      assert.deepEqual(s.writes, []);
      assertPrivateOnly(s, initial.published);
    },
  );

  check(
    tactic +
      " discards generated text if My Products drops the target during generation",
    async (s) => {
      const published = structuredClone(s.saved.published);
      const { requests, run } = installGenerators(s, tactic);
      s.duringAI = () => {
        s.saved.my_products = s.saved.my_products.filter(
          (p) => p.id !== second.id,
        );
      };
      const result = await run();
      assert.deepEqual(Object.keys(result), ["error"]);
      assert.equal(requests.length, 1);
      assert.equal(s.stockReads.length, 2);
      assert.ok(!s.stockReads.at(-1).includes(second.id));
      assert.deepEqual(s.writes, []);
      assertPrivateOnly(s, published);
    },
  );

  check(
    tactic +
      " refuses malformed generator results without altering the store or calendar",
    async (s) => {
      const initial = structuredClone(s.saved);
      const calendar = structuredClone(s.calendar);
      const { requests, responses, run } = installGenerators(s, tactic);
      responses.intro.headline = "<span>Markup</span>";
      responses.description.description =
        tactic === "use" ? "x".repeat(801) : "Invalid\u0000copy";
      responses.search.seo.keywords = ["brush", "Brush ", "kitchen"];
      responses.series.series[2].caption = "Checkout now";
      assert.deepEqual(Object.keys(await run()), ["error"]);
      assert.equal(requests.length, 1);
      assert.deepEqual(s.writes, []);
      assert.deepEqual(s.saved, initial);
      assert.deepEqual(s.calendar, calendar);
      assertPrivateOnly(s, initial.published);
    },
  );
}

check(
  "Invalid positions, homepage content and stale versions cannot start campaign automation",
  async (s) => {
    const { requests, version } = installGenerators(s, "social");
    for (const [index, expected] of [
      [0, version],
      [-1, version],
      [4, version],
      [1.5, version],
      ["2", version],
      [2, version - 1],
      [2, version + 1],
    ]) {
      assert.ok((await generateOptimization(s.target, index, expected)).error);
    }
    assert.deepEqual(requests, []);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A changed calendar version cancels an in-flight campaign suggestion without writing the response",
  async (s) => {
    const { requests, run } = installGenerators(s, "social");
    s.duringAI = () => {
      s.calendarVersion++;
      s.calendar[2].caption = "Updated by the merchant.";
    };
    assert.deepEqual(Object.keys(await run()), ["error"]);
    assert.equal(requests.length, 1);
    assert.equal(s.calendar[2].caption, "Updated by the merchant.");
    assert.deepEqual(s.writes, []);
  },
);

// The merchant's eligible offers may include more products than their draft.
function setSelectionSize(s, count) {
  const selected = count
    ? [
        second,
        ...Array.from({ length: count - 1 }, (_, i) =>
          product(10 + i, "Kitchen item " + i),
        ),
      ]
    : [];
  s.saved.my_products = structuredClone([other, ...selected].reverse());
  const ids = selected.map((p) => p.id);
  s.saved.draft.productIds = ids;
  s.saved.draft.prices = Object.fromEntries(ids.map((id) => [id, 2099]));
  s.saved.draft.studio.copy = {};
  s.stock = new Map(
    ids.map((id) => [
      id,
      { ready_to_ship: true, qc_passed: true, own_units: 1 },
    ]),
  );
  s.saved.published.products = selected.map((p, i) => ({
    ...p,
    index: i + 1,
    available: true,
    priceCents: 2099,
  }));
  return ids;
}
for (const size of [0, 21]) {
  check(
    "A draft of " +
      size +
      " items is blocked before any eligibility lookup, AI call or save",
    async (s) => {
      const stale = await proposal(s, "search");
      s.stockReads.length = 0;
      setSelectionSize(s, size);
      const { run, requests } = installGenerators(s, "search");
      assert.ok((await previewOptimization(s.target)).error);
      assert.ok((await run()).error);
      assert.ok((await approveOptimization(stale)).error);
      assert.deepEqual(s.stockReads, []);
      assert.deepEqual(requests, []);
      assert.deepEqual(s.writes, []);
      assert.equal(readHostedStore(s.saved.published), null);
    },
  );
}
check(
  "The twenty-item boundary allows an approved single-product edit and preserves all other selections and checkout state",
  async (s) => {
    const ids = setSelectionSize(s, 20);
    const before = structuredClone(s.saved);
    const { run, requests } = installGenerators(s, "search");
    const generated = await run();
    assert.equal(generated.text, copy);
    assert.deepEqual(requests, [{ kind: "search", args: [second.id] }]);
    assert.deepEqual(s.writes, []);
    const a = await approval(s, 0, generated.text);
    assert.equal((await approveOptimization(a)).revision, 10);
    const expected = structuredClone(before.draft);
    expected.studio.productSeo = {
      [second.id]: { title: "", description: copy },
    };
    assert.deepEqual(s.saved.draft, expected);
    assert.deepEqual(s.saved.published, before.published);
    assert.equal(s.writes.length, 1);
    const preview = readHostedStore(s.saved.published);
    assert.equal(preview.products.length, 20);
    assert.equal(preview.checkoutEnabled, false);
    for (const checked of s.stockReads)
      assert.deepEqual([...checked].sort(), [...ids].sort());
  },
);

// M6. Use the real authorized preview and proposal shape in all review modes.
const { reviewChanges } = await import("../src/components/store-builder/review-changes.ts");
const { propose } = await import(source("lib/optimization-edit.ts"));
for(const tactic of allTactics){
  check(tactic+" compares the accepted proposal without changing store, checkout or calendar",async s=>{
    const prior=structuredClone(s.saved);
    const posts=structuredClone(s.calendar);
    const a=await proposal(s,tactic);
    const {snapshot}=await previewOptimization(a.target);
    const accepted=propose(snapshot,a.edit);
    assert.ok(accepted);
    const context={ready:true,revision:s.saved.revision,scope:s.target.scope};
    const diff=reviewChanges(context,snapshot,accepted);
    assert.equal(diff.kind,tactic==="order"?"move":"text");
    assert.equal(reviewChanges({...context,revision:10},snapshot,accepted),null);
    assert.ok(!JSON.stringify(diff).includes(second.id));
    assert.deepEqual(s.writes,[]);
    assert.deepEqual(s.saved,prior);
    assert.deepEqual(s.calendar,posts);
    assertPrivateOnly(s,prior.published);
  });
}


// M7. Feed each generated suggestion back through the customer's proposal rules.
const { alternativeFor } = await import("../src/components/store-builder/review-alternative.ts");
for(const tactic of generatedTactics){
 check(tactic+" offers two distinct private alternatives without changing the selection or saving",async s=>{
   const initial=structuredClone(s.saved);
   const calendar=structuredClone(s.calendar);
   const {slot,run}=installGenerators(s,tactic);
   const {snapshot}=await previewOptimization(s.target);
   const original="A practical brush for daily use.";
   const {text:suggestion}=await run();
   const pending={snapshot,slot,original,suggestion};
   const ctx={ready:true,scope:s.target.scope,revision:s.target.revision};
   const candidate=alternativeFor(pending,ctx,snapshot,slot,original);
   assert.equal(candidate,copy);
   const kept=propose(snapshot,{slot,text:original});
   const accepted=propose(snapshot,{slot,text:candidate});
   assert.equal(kept.after,original);
   assert.equal(accepted.after,copy);
   assert.equal(kept.before,accepted.before);
   const reloaded=await previewOptimization(s.target);
   assert.equal(alternativeFor(pending,ctx,reloaded.snapshot,slot,original),undefined);
   assert.deepEqual(s.writes,[]);
   assert.deepEqual(s.saved,initial);
   assert.deepEqual(s.calendar,calendar);
   assertPrivateOnly(s,initial.published);
 });
}

// M8. Apply the cumulative patch to a throwaway copy and drive the real
// review handlers. The hook and external service implementations are doubles.
const { dialogHarness } = await import("./review-dialog.mjs");
const openDialog = dialogHarness(
  root,
  {
    previewOptimization,
    approveOptimization,
    generateOptimization,
    rollbackOptimization,
  },
  await import(source("lib/optimization-edit.ts")),
  await import(source("lib/promotion-calendar.ts")),
);
const personalCopy = "  My brush for everyday cleaning.  ";
async function acceptSuggestion(s, tactic, original = personalCopy) {
  const { requests, slot } = installGenerators(s, tactic);
  const view = await openDialog(s.target);
  if (tactic === "social")
    view().post.onChange({ target: { value: String(slot) } });
  view().editor.onChange({ target: { value: original } });
  await view().button("Suggest with AI").onClick();
  assert.equal(view().editor.value, original);
  assert.equal(view().choice.suggestion, copy);
  assert.equal(view().confirmation, undefined);
  view().choice.onChoose(true);
  assert.equal(view().editor.value, copy);
  assert.equal(view().confirmation.checked, false);
  return { requests, view };
}
for (const tactic of generatedTactics) {
  check(
    tactic +
      " restores exact unsaved text and reuses the suggestion without another request or write",
    async (s) => {
      const prior = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const { view, requests } = await acceptSuggestion(s, tactic);
      const save = tactic === "social" ? "Save caption" : "Save to draft";
      for (let i = 0; i < 2; i++) {
        view().confirmation.onChange({ target: { checked: true } });
        assert.equal(view().button(save).disabled, false);
        view().button("Undo AI suggestion").onClick();
        assert.equal(view().editor.value, personalCopy);
        assert.equal(view().confirmation.checked, false);
        assert.equal(view().button(save).disabled, true);
        view().confirmation.onChange({ target: { checked: true } });
        view().button("Redo AI suggestion").onClick();
        assert.equal(view().editor.value, copy);
        assert.equal(view().confirmation.checked, false);
        assert.equal(view().button(save).disabled, true);
      }
      assert.equal(requests.length, 1);
      assert.deepEqual(s.writes, []);
      assert.deepEqual(s.saved, prior);
      assert.deepEqual(s.calendar, posts);
      assertPrivateOnly(s, prior.published);
    },
  );
}
check(
  "Manual typing retires the suggestion even if the merchant later retypes it exactly",
  async (s) => {
    const { view } = await acceptSuggestion(s, "scan");
    for (const value of ["New wording", copy]) {
      view().editor.onChange({ target: { value } });
      assert.equal(view().button("Undo AI suggestion"), undefined);
      assert.equal(view().button("Redo AI suggestion"), undefined);
    }
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An unfinished blank draft is recoverable and remains ineligible for saving",
  async (s) => {
    const { view } = await acceptSuggestion(s, "intro", "");
    view().button("Undo AI suggestion").onClick();
    assert.equal(view().editor.value, "");
    assert.equal(view().button("Save to draft"), undefined);
    view().button("Redo AI suggestion").onClick();
    assert.equal(view().editor.value, copy);
    assert.equal(view().button("Save to draft").disabled, true);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A selected post change clears the earlier caption history in both directions",
  async (s) => {
    const { view } = await acceptSuggestion(s, "social");
    for (const value of ["1", "2"]) {
      view().post.onChange({ target: { value } });
      if (value === "1") view().button("Discard and switch post").onClick();
      assert.equal(view().post.value, Number(value));
      assert.equal(view().button("Undo AI suggestion"), undefined);
      assert.equal(view().button("Redo AI suggestion"), undefined);
    }
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A stale revision removes the wording controls and blocks the stale save",
  async (s) => {
    const { view } = await acceptSuggestion(s, "use");
    view().context.revision++;
    assert.equal(view().button("Undo AI suggestion"), undefined);
    view().confirmation.onChange({ target: { checked: true } });
    await view().button("Save to draft").onClick();
    assert.deepEqual(s.writes, []);
  },
);
check(
  "After an approved private save only the existing version undo remains",
  async (s) => {
    const published = structuredClone(s.saved.published);
    const { view } = await acceptSuggestion(s, "scan");
    view().confirmation.onChange({ target: { checked: true } });
    await view().button("Save to draft").onClick();
    assert.equal(view().editor, undefined);
    assert.equal(view().button("Undo AI suggestion"), undefined);
    assert.equal(view().button("Undo saved change").disabled, true);
    assert.equal(s.writes.length, 1);
    assert.equal(s.saved.draft.studio.copy[second.id], copy);
    assertPrivateOnly(s, published);
  },
);
check(
  "A second accepted suggestion replaces only the most recent wording pair",
  async (s) => {
    const { requests, responses } = installGenerators(s, "scan");
    const view = await openDialog(s.target);
    view().editor.onChange({ target: { value: personalCopy } });
    const latest = "Daily cleaning with a dish brush.";
    for (const suggestion of [copy, latest]) {
      responses.description.description = suggestion;
      await view().button("Suggest with AI").onClick();
      assert.equal(view().button("Undo AI suggestion"), undefined);
      view().choice.onChoose(true);
    }
    view().button("Undo AI suggestion").onClick();
    assert.equal(view().editor.value, copy);
    assert.equal(view().button("Undo AI suggestion"), undefined);
    view().button("Redo AI suggestion").onClick();
    assert.equal(view().editor.value, latest);
    assert.equal(requests.length, 2);
    assert.deepEqual(s.writes, []);
  },
);
check("A withdrawn product cannot be saved after redo", async (s) => {
  const initial = structuredClone(s.saved);
  const { view } = await acceptSuggestion(s, "scan");
  view().button("Undo AI suggestion").onClick();
  view().button("Redo AI suggestion").onClick();
  s.saved.my_products = s.saved.my_products.filter(
    (row) => row.id !== second.id,
  );
  view().confirmation.onChange({ target: { checked: true } });
  await view().button("Save to draft").onClick();
  assert.equal(view().button("Undo AI suggestion"), undefined);
  assert.equal(view().button("Save to draft"), undefined);
  assert.deepEqual(s.writes, []);
  assert.deepEqual(s.saved.draft, initial.draft);
  assertPrivateOnly(s, initial.published);
});

// M9. Losing local review state must require an explicit discard.
function escapeReview(view) {
  let cancelled = false;
  view().dialog.onCancel({
    preventDefault() {
      cancelled = true;
    },
  });
  assert.equal(cancelled, true);
}
function expectWarning(view, destination) {
  const current = view();
  assert.equal(current.closed, 0);
  assert.equal(current.dialog.role, "alertdialog");
  assert.equal(current.dialog["aria-describedby"], "warning-id");
  assert.match(current.description, /Leaving clears/);
  assert.equal(current.editor, undefined);
  assert.equal(current.confirmation, undefined);
  assert.equal(current.button("Save to draft"), undefined);
  assert.equal(current.button("Save caption"), undefined);
  assert.equal(current.button("Stay in review").type, "button");
  assert.equal(current.button(destination).type, "button");
}
for (const tactic of generatedTactics) {
  check(
    tactic +
      " retains exact local edits and removes prior approval after a cancelled exit",
    async (s) => {
      const prior = structuredClone(s.saved);
      const calendar = structuredClone(s.calendar);
      s.target.tactic = tactic;
      const view = await openDialog(s.target);
      view().editor.onChange({ target: { value: personalCopy } });
      view().confirmation.onChange({ target: { checked: true } });
      view().button("Cancel").onClick();
      expectWarning(view, "Discard and close");
      view().button("Stay in review").onClick();
      assert.equal(view().editor.value, personalCopy);
      assert.equal(view().confirmation.checked, false);
      assert.equal(view().closed, 0);
      view().button("Cancel").onClick();
      view().button("Discard and close").onClick();
      assert.equal(view().closed, 1);
      assert.deepEqual(s.writes, []);
      assert.deepEqual(s.saved, prior);
      assert.deepEqual(s.calendar, calendar);
      assertPrivateOnly(s, prior.published);
    },
  );
}
check(
  "Escape in the warning returns to the editor without discarding a blank edit",
  async (s) => {
    const view = await openDialog(s.target);
    view().editor.onChange({ target: { value: "" } });
    escapeReview(view);
    expectWarning(view, "Discard and close");
    escapeReview(view);
    assert.equal(view().editor.value, "");
    assert.equal(view().closed, 0);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An untouched starter or exactly reverted edit can close immediately",
  async (s) => {
    const view = await openDialog(s.target);
    const starter = view().editor.value;
    view().editor.onChange({ target: { value: personalCopy } });
    view().editor.onChange({ target: { value: starter } });
    escapeReview(view);
    assert.equal(view().closed, 1);
    assert.deepEqual(s.writes, []);
  },
);
check("Layout review never warns about unsaved wording", async (s) => {
  s.target.tactic = "order";
  const view = await openDialog(s.target);
  view().button("Cancel").onClick();
  assert.equal(view().closed, 1);
  assert.deepEqual(s.writes, []);
});
check(
  "An unchosen AI comparison survives cancelling a close without another request",
  async (s) => {
    const { requests } = installGenerators(s, "intro");
    const view = await openDialog(s.target);
    const starter = view().editor.value;
    await view().button("Suggest with AI").onClick();
    view().button("Cancel").onClick();
    expectWarning(view, "Discard and close");
    escapeReview(view);
    assert.equal(view().choice.current, starter);
    assert.equal(view().choice.suggestion, copy);
    assert.equal(requests.length, 1);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A redo opportunity survives an attempted post switch even after restoring the starter",
  async (s) => {
    const { requests } = installGenerators(s, "social");
    const view = await openDialog(s.target);
    view().post.onChange({ target: { value: "2" } });
    const starter = view().editor.value;
    await view().button("Suggest with AI").onClick();
    view().choice.onChoose(true);
    view().button("Undo AI suggestion").onClick();
    assert.equal(view().editor.value, starter);
    view().post.onChange({ target: { value: "1" } });
    expectWarning(view, "Discard and switch post");
    view().button("Stay in review").onClick();
    assert.equal(view().post.value, 2);
    assert.equal(view().editor.value, starter);
    view().button("Redo AI suggestion").onClick();
    assert.equal(view().editor.value, copy);
    assert.equal(requests.length, 1);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Season navigation waits for discard before loading another campaign",
  async (s) => {
    const { view } = await acceptSuggestion(s, "social");
    const reads = s.stockReads.length;
    const prior = structuredClone(s.calendar);
    view().season.onChange({ target: { value: "Everyday" } });
    expectWarning(view, "Discard and switch season");
    assert.equal(s.stockReads.length, reads);
    view().button("Stay in review").onClick();
    assert.equal(view().editor.value, copy);
    assert.equal(view().season.value, "New Year");
    assert.equal(view().post.value, 2);
    view().season.onChange({ target: { value: "Everyday" } });
    view().button("Discard and switch season").onClick();
    assert.equal(view().season.value, "Everyday");
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(view().choice, undefined);
    assert.equal(view().button("Undo AI suggestion"), undefined);
    assert.deepEqual(s.calendar, prior);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A stale revision during the prompt prevents the requested post switch",
  async (s) => {
    const { view } = await acceptSuggestion(s, "social");
    view().post.onChange({ target: { value: "1" } });
    expectWarning(view, "Discard and switch post");
    view().context.revision++;
    view().button("Discard and switch post").onClick();
    assert.equal(view().post.value, 2);
    assert.equal(view().editor.value, copy);
    assert.equal(view().button("Undo AI suggestion"), undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Homepage, same post, missing post and unknown season cannot discard the current caption",
  async (s) => {
    const { view } = await acceptSuggestion(s, "social");
    for (const value of ["0", "2", "999", "1.5", "bad"]) {
      view().post.onChange({ target: { value } });
      assert.equal(view().post.value, 2);
    }
    for (const value of ["New Year", "invalid"]) {
      view().season.onChange({ target: { value } });
      assert.equal(view().season.value, "New Year");
    }
    assert.equal(view().editor.value, copy);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An active approved save cannot be closed with Escape and Done needs no discard",
  async (s) => {
    const published = structuredClone(s.saved.published);
    const { view } = await acceptSuggestion(s, "scan");
    view().confirmation.onChange({ target: { checked: true } });
    const completion = view().button("Save to draft").onClick();
    escapeReview(view);
    assert.equal(view().closed, 0);
    assert.equal(view().button("Stay in review"), undefined);
    await completion;
    view().button("Done").onClick();
    assert.equal(view().closed, 1);
    assert.equal(s.writes.length, 1);
    assertPrivateOnly(s, published);
  },
);
check(
  "A rejected save can be inspected before the merchant closes the local preview",
  async (s) => {
    const { view } = await acceptSuggestion(s, "scan");
    s.saved.my_products = s.saved.my_products.filter(
      (row) => row.id !== second.id,
    );
    view().confirmation.onChange({ target: { checked: true } });
    await view().button("Save to draft").onClick();
    view().button("Cancel").onClick();
    expectWarning(view, "Discard and close");
    view().button("Stay in review").onClick();
    assert.equal(view().editor.value, copy);
    assert.equal(view().editor.disabled, true);
    assert.equal(view().button("Save to draft"), undefined);
    assert.deepEqual(s.writes, []);
  },
);

// M10. The browser decides whether to show a confirmation prompt. These
// tests inspect the request and its cleanup, never a live window.
function expectExitWarning(view, active) {
  const { browser } = view();
  assert.equal(browser.count, active ? 1 : 0);
  assert.deepEqual(browser.leave(), {
    prevented: active,
    legacy: active ? true : undefined,
  });
}
for (const tactic of generatedTactics) {
  check(
    tactic +
      " requests a browser exit warning only while wording differs, without saving or duplicating listeners",
    async (s) => {
      const initial = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      s.target.tactic = tactic;
      const view = await openDialog(s.target);
      const original = view().editor.value;
      expectExitWarning(view, false);
      for (const value of [personalCopy, "Another local edit.", ""]) {
        view().editor.onChange({ target: { value } });
        expectExitWarning(view, true);
        assert.equal(view().editor.value, value);
        assert.ok(
          view().messages.some((message) =>
            String(message).includes("Leaving this page"),
          ),
        );
      }
      assert.equal(view().browser.adds, 1);
      assert.equal(view().browser.removes, 0);
      view().editor.onChange({ target: { value: original } });
      expectExitWarning(view, false);
      assert.equal(view().browser.removes, 1);
      assert.deepEqual(s.writes, []);
      assert.deepEqual(s.saved, initial);
      assert.deepEqual(s.calendar, posts);
      assertPrivateOnly(s, initial.published);
    },
  );
}
check(
  "A pending comparison alone protects an untouched starter until Keep current wording",
  async (s) => {
    const { requests } = installGenerators(s, "intro");
    const view = await openDialog(s.target);
    const original = view().editor.value;
    await view().button("Suggest with AI").onClick();
    expectExitWarning(view, true);
    assert.equal(view().choice.suggestion, copy);
    view().choice.onChoose(false);
    assert.equal(view().editor.value, original);
    expectExitWarning(view, false);
    assert.equal(requests.length, 1);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An available redo stays protected even when the starter is back in the editor",
  async (s) => {
    const { requests } = installGenerators(s, "scan");
    const view = await openDialog(s.target);
    const original = view().editor.value;
    await view().button("Suggest with AI").onClick();
    view().choice.onChoose(true);
    expectExitWarning(view, true);
    view().button("Undo AI suggestion").onClick();
    assert.equal(view().editor.value, original);
    expectExitWarning(view, true);
    view().button("Redo AI suggestion").onClick();
    expectExitWarning(view, true);
    assert.equal(view().browser.adds, 1);
    assert.equal(requests.length, 1);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Staying in a discard warning retains protection and confirmed close removes it",
  async (s) => {
    const { view } = await acceptSuggestion(s, "search");
    const browser = view().browser;
    escapeReview(view);
    expectExitWarning(view, true);
    escapeReview(view);
    expectExitWarning(view, true);
    assert.equal(view().editor.value, copy);
    view().button("Cancel").onClick();
    view().button("Discard and close").onClick();
    assert.equal(view().closed, 1);
    expectExitWarning(view, false);
    assert.equal(browser.removes, 1);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Discarding a caption before switching posts removes the original exit warning",
  async (s) => {
    const { view } = await acceptSuggestion(s, "social");
    expectExitWarning(view, true);
    view().post.onChange({ target: { value: "1" } });
    expectExitWarning(view, true);
    view().button("Discard and switch post").onClick();
    assert.equal(view().post.value, 1);
    expectExitWarning(view, false);
    view().editor.onChange({ target: { value: personalCopy } });
    expectExitWarning(view, true);
    assert.equal(view().browser.adds, 2);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Switching seasons after explicit discard removes protection before another preview loads",
  async (s) => {
    const { view } = await acceptSuggestion(s, "social");
    view().season.onChange({ target: { value: "Everyday" } });
    expectExitWarning(view, true);
    view().button("Discard and switch season").onClick();
    expectExitWarning(view, false);
    await new Promise((resolve) => setImmediate(resolve));
    expectExitWarning(view, false);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "The review never removes an independent parent draft warning",
  async (s) => {
    const view = await openDialog(s.target);
    const browser = view().browser;
    let parentEvents = 0;
    const parent = (event) => {
      parentEvents++;
      event.preventDefault();
    };
    browser.addEventListener("beforeunload", parent);
    view().editor.onChange({ target: { value: personalCopy } });
    assert.equal(view().browser.count, 2);
    assert.equal(browser.leave().prevented, true);
    view().unmount();
    assert.equal(browser.count, 1);
    assert.deepEqual(browser.leave(), { prevented: true, legacy: undefined });
    assert.equal(parentEvents, 2);
    browser.removeEventListener("beforeunload", parent);
    assert.equal(browser.count, 0);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An approved layout save is protected only in flight even though it has no text editor",
  async (s) => {
    s.target.tactic = "order";
    const published = structuredClone(s.saved.published);
    const view = await openDialog(s.target);
    expectExitWarning(view, false);
    view().confirmation.onChange({ target: { checked: true } });
    const completion = view().button("Save to draft").onClick();
    expectExitWarning(view, true);
    assert.ok(
      view().messages.some((message) =>
        String(message).includes("Keep this page open"),
      ),
    );
    await completion;
    expectExitWarning(view, false);
    assert.equal(s.writes.length, 1);
    assertPrivateOnly(s, published);
  },
);
check(
  "A rejected save leaves the local wording protected without retrying the write",
  async (s) => {
    const { view } = await acceptSuggestion(s, "scan");
    s.saved.my_products = s.saved.my_products.filter(
      (row) => row.id !== second.id,
    );
    view().confirmation.onChange({ target: { checked: true } });
    await view().button("Save to draft").onClick();
    expectExitWarning(view, true);
    assert.equal(view().editor.value, copy);
    assert.equal(view().editor.disabled, true);
    assert.deepEqual(s.writes, []);
  },
);
for (const tactic of ["scan", "social"]) {
  check(
    tactic +
      " keeps one warning through private save, cleans up, and guards an explicit restore independently",
    async (s) => {
      const initial = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const { view } = await acceptSuggestion(s, tactic);
      expectExitWarning(view, true);
      view().confirmation.onChange({ target: { checked: true } });
      const save = view()
        .button(tactic === "social" ? "Save caption" : "Save to draft")
        .onClick();
      expectExitWarning(view, true);
      await save;
      expectExitWarning(view, false);
      assert.equal(view().browser.adds, 1);
      assert.equal(view().browser.removes, 1);
      assert.equal(s.writes.length, 1);
      view().context.revision = s.saved.revision;
      view().confirmation.onChange({ target: { checked: true } });
      const restore = view().button("Undo saved change").onClick();
      expectExitWarning(view, true);
      await restore;
      expectExitWarning(view, false);
      assert.equal(view().browser.adds, 2);
      assert.equal(view().browser.removes, 2);
      assert.equal(s.writes.length, 2);
      assert.deepEqual(s.saved.draft, initial.draft);
      assert.deepEqual(s.calendar, posts);
      assertPrivateOnly(s, initial.published);
    },
  );
}

// M11. A lost response must be checked with fresh reads only. Simulate
// interruption after the private write has already reached its destination.
function interruptReceipt(s, tactic, undo = false) {
  const call = s.viewer.supabase.rpc;
  s.viewer.supabase.rpc = async (name, args) => {
    const value = await call(name, args);
    if (
      tactic === "social"
        ? name === "ds_studio_calendar" && args.p_posts !== null
        : undo
          ? name === "ds_studio_version_action" && args.p_op === "restore"
          : name === "ds_store_save"
    ) {
      throw Error("Synthetic private receipt loss");
    }
    return value;
  };
  return () => {
    s.viewer.supabase.rpc = call;
  };
}
async function ambiguousReview(s, tactic, undo = false) {
  s.target.tactic = tactic;
  const view = await openDialog(s.target);
  if (tactic !== "order")
    view().editor.onChange({ target: { value: personalCopy } });
  const save = tactic === "social" ? "Save caption" : "Save to draft";
  if (undo) {
    view().confirmation.onChange({ target: { checked: true } });
    await view().button(save).onClick();
    view().context.revision = s.saved.revision;
  }
  const restoreService = interruptReceipt(s, tactic, undo);
  view().confirmation.onChange({ target: { checked: true } });
  const button = view().button(undo ? "Undo saved change" : save);
  await Promise.all([button.onClick(), button.onClick()]);
  restoreService();
  assert.equal(s.writes.length, undo ? 2 : 1);
  assert.equal(view().confirmation, undefined);
  assert.equal(view().button(save), undefined);
  assert.equal(view().button("Undo saved change"), undefined);
  assert.ok(view().button("Check saved version"));
  return view;
}
for (const tactic of allTactics) {
  for (const undo of [false, true]) {
    check(
      tactic +
        " verifies an interrupted " +
        (undo ? "restore" : "save") +
        " without replay, duplicate writes or new approval",
      async (s) => {
        const initial = structuredClone(s.saved);
        const posts = structuredClone(s.calendar);
        const view = await ambiguousReview(s, tactic, undo);
        const after = structuredClone(s.saved);
        const afterPosts = structuredClone(s.calendar);
        const writes = structuredClone(s.writes);
        const reads = s.stockReads.length;
        const button = view().button("Check saved version");
        const first = button.onClick();
        assert.equal(view().button("Checking version…").disabled, true);
        await Promise.all([first, button.onClick()]);
        assert.equal(s.stockReads.length, reads + 1);
        const version = tactic === "social" ? (undo ? 5 : 4) : undo ? 11 : 10;
        assert.ok(
          view().messages.some((text) =>
            String(text).includes(
              "V" +
                version +
                " matches the " +
                (undo ? "restore" : "proposed change"),
            ),
          ),
          JSON.stringify({ alerts: view().alerts, messages: view().messages }),
        );
        assert.equal(view().button("Check saved version"), undefined);
        assert.equal(view().confirmation, undefined);
        assert.equal(view().button("Undo saved change"), undefined);
        assert.deepEqual(view().alerts, []);
        expectExitWarning(view, false);
        assert.deepEqual(s.saved, after);
        assert.deepEqual(s.calendar, afterPosts);
        assert.deepEqual(s.writes, writes);
        if (undo) {
          assert.deepEqual(s.saved.draft, initial.draft);
          assert.deepEqual(s.calendar, posts);
        }
        assertPrivateOnly(s, initial.published);
      },
    );
  }
}
for (const [label, mutate, tactic = "scan"] of [
  [
    "the selected item is withdrawn",
    (s) =>
      (s.saved.my_products = s.saved.my_products.filter(
        (row) => row.id !== second.id,
      )),
  ],
  ["the merchant loses edit rights", (s) => (s.saved.can_edit = false)],
  ["the price changes", (s) => s.saved.draft.prices[second.id]++],
  ["the user changes", (s) => (s.viewer.user.id = "another-user")],
  [
    "an unrelated part of the draft changes",
    (s) => (s.saved.draft.name = "Other name"),
  ],
  ["another revision supersedes the matching text", (s) => s.saved.revision++],
  [
    "another post differs at the expected version",
    (s) => (s.calendar[3].caption = "A different caption."),
    "social",
  ],
  ["calendar version advances again", (s) => s.calendarVersion++, "social"],
]) {
  check(
    "Version check preserves the local edit without confirming a match when " +
      label,
    async (s) => {
      const view = await ambiguousReview(s, tactic);
      const published = structuredClone(s.saved.published);
      mutate(s);
      const saved = structuredClone(s.saved);
      await view().button("Check saved version").onClick();
      assert.ok(
        view().alerts.some((text) => String(text).includes("Could not verify")),
      );
      assert.equal(
        view().messages.some((text) => String(text).includes("matches the")),
        false,
      );
      assert.equal(view().editor.value, personalCopy);
      assert.equal(view().editor.disabled, true);
      assert.equal(view().confirmation, undefined);
      assert.ok(view().button("Check saved version"));
      expectExitWarning(view, true);
      assert.equal(s.writes.length, 1);
      assert.deepEqual(s.saved, saved);
      assert.deepEqual(s.saved.published, published);
      assert.equal(readHostedStore(s.saved.published).checkoutEnabled, false);
    },
  );
}
check(
  "A temporary read failure can be rechecked without reissuing the pending save",
  async (s) => {
    const view = await ambiguousReview(s, "scan");
    const call = s.viewer.supabase.rpc;
    s.viewer.supabase.rpc = async () => {
      throw Error("Synthetic internal detail");
    };
    await view().button("Check saved version").onClick();
    assert.doesNotMatch(view().alerts.join(" "), /internal detail/);
    assert.equal(view().editor.value, personalCopy);
    assert.equal(s.writes.length, 1);
    s.viewer.supabase.rpc = call;
    await view().button("Check saved version").onClick();
    assert.ok(
      view().messages.some((text) => String(text).includes("V10 matches")),
    );
    assert.equal(s.writes.length, 1);
  },
);
check(
  "A changed local merchant context cannot start a verification read",
  async (s) => {
    const view = await ambiguousReview(s, "social");
    const reads = s.stockReads.length;
    view().context.scope = "other:company";
    assert.equal(view().button("Check saved version"), undefined);
    assert.equal(view().confirmation, undefined);
    assert.equal(s.stockReads.length, reads);
    assert.equal(s.writes.length, 1);
  },
);
check(
  "An approval rejected before writing never becomes a successful save by checking",
  async (s) => {
    const initial = structuredClone(s.saved);
    const { view } = await acceptSuggestion(s, "scan");
    s.saved.can_edit = false;
    view().confirmation.onChange({ target: { checked: true } });
    await view().button("Save to draft").onClick();
    s.saved.can_edit = true;
    await view().button("Check saved version").onClick();
    assert.equal(view().editor.value, copy);
    assert.ok(
      view().alerts.some((message) =>
        String(message).includes("Could not verify"),
      ),
    );
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
    assert.deepEqual(s.saved, initial);
    assertPrivateOnly(s, initial.published);
  },
);

// M12. Fake browser only. No real clipboard or service is accessed.
for (const tactic of generatedTactics) {
  check(
    tactic +
      " copies only the exact visible merchant edit after a deliberate click, without replaying the change",
    async (s) => {
      const view = await ambiguousReview(s, tactic);
      const { browser } = view();
      const stored = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const reads = s.stockReads.length;
      const writes = structuredClone(s.writes);
      assert.deepEqual(browser.clipboardWrites, []);
      const button = view().button("Copy my wording");
      assert.equal(button.type, "button");
      const first = button.onClick();
      assert.equal(view().button("Copying…").disabled, true);
      assert.equal(view().button("Check saved version").disabled, true);
      await Promise.all([first, button.onClick()]);
      assert.equal(view().editor.value, personalCopy);
      assert.deepEqual(browser.clipboardWrites, [personalCopy]);
      assert.equal(browser.clipboardReads, 0);
      assert.equal(browser.selections, 0);
      assert.ok(
        view().messages.some((message) =>
          String(message).includes("Save status is unchanged"),
        ),
      );
      assert.equal(view().confirmation, undefined);
      assert.equal(view().button("Suggest with AI"), undefined);
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(s.writes, writes);
      assert.deepEqual(s.calendar, posts);
      assert.deepEqual(s.saved, stored);
      assertPrivateOnly(s, stored.published);
      expectExitWarning(view, true);
      await view().button("Check saved version").onClick();
      assert.equal(view().button("Copy my wording"), undefined);
      assert.deepEqual(browser.clipboardWrites, [personalCopy]);
      assert.deepEqual(s.writes, writes);
      expectExitWarning(view, false);
    },
  );
}
for (const reason of ["unsupported", "rejected", "synchronous failure"]) {
  check(
    "Clipboard fallback provides selectable read-only wording when access fails (" +
      reason +
      ")",
    async (s) => {
      const view = await ambiguousReview(s, "scan");
      const { browser } = view();
      if (reason === "unsupported") delete browser.navigator.clipboard;
      else
        browser.navigator.clipboard.writeText = () => {
          if (reason === "rejected")
            return Promise.reject(Error("Private failure detail"));
          throw Error("Private failure detail");
        };
      await view().button("Copy my wording").onClick();
      assert.equal(view().editor.disabled, false);
      assert.equal(view().editor.readOnly, true);
      assert.equal(browser.selections, 1);
      assert.equal(view().confirmation, undefined);
      assert.equal(view().button("Save to draft"), undefined);
      assert.match(view().messages.join(" "), /Clipboard unavailable/);
      assert.doesNotMatch(
        [...view().messages, ...view().alerts].join(" "),
        /Private failure detail|was copied/,
      );
      view().editor.onChange({ target: { value: "Attempted replacement" } });
      assert.equal(view().editor.value, personalCopy);
      await view().button("Select my wording").onClick();
      assert.equal(browser.selections, 2);
      assert.equal(browser.clipboardReads, 0);
      assert.deepEqual(browser.clipboardWrites, []);
      assert.equal(s.writes.length, 1);
      expectExitWarning(view, true);
    },
  );
}
check(
  "Multilingual merchant wording survives a failed save with literal spacing",
  async (s) => {
    const wording = "  അടുക്കള 🧽  أدوات المطبخ  ";
    const view = await openDialog(s.target);
    view().editor.onChange({ target: { value: wording } });
    assert.equal(view().button("Copy my wording"), undefined);
    s.lostResponse = true;
    view().confirmation.onChange({ target: { checked: true } });
    await view().button("Save to draft").onClick();
    await view().button("Copy my wording").onClick();
    assert.deepEqual(view().browser.clipboardWrites, [wording]);
    assert.equal(s.writes.length, 1);
  },
);
check(
  "Changing local company, revision or readiness hides the recovery control",
  async (s) => {
    const view = await ambiguousReview(s, "social");
    const { context, browser } = view();
    for (const change of [
      { scope: "other:company" },
      { revision: 55 },
      { ready: false },
    ]) {
      const saved = { ...context };
      Object.assign(context, change);
      assert.equal(view().button("Copy my wording"), undefined);
      Object.assign(context, saved);
    }
    assert.deepEqual(browser.clipboardWrites, []);
    assert.equal(browser.clipboardReads, 0);
  },
);
check(
  "An unchanged AI proposal cannot be copied as a merchant edit",
  async (s) => {
    const { view } = await acceptSuggestion(s, "search");
    s.lostResponse = true;
    view().confirmation.onChange({ target: { checked: true } });
    await view().button("Save to draft").onClick();
    assert.ok(view().button("Check saved version"));
    assert.equal(view().button("Copy my wording"), undefined);
    assert.deepEqual(view().browser.clipboardWrites, []);
  },
);
for (const [tactic, undo] of [
  ["order", false],
  ["scan", true],
]) {
  check(
    (undo ? "Interrupted restore" : "Layout proposal") +
      " offers no merchant wording recovery action",
    async (s) => {
      const view = await ambiguousReview(s, tactic, undo);
      assert.equal(view().button("Copy my wording"), undefined);
      assert.deepEqual(view().browser.clipboardWrites, []);
    },
  );
}
check(
  "An invalid multiline proposal cannot enter the save or recovery flow",
  async (s) => {
    const view = await openDialog(s.target);
    const wording = "Two lines\nof merchant wording";
    view().editor.onChange({ target: { value: wording } });
    assert.equal(view().confirmation, undefined);
    assert.equal(view().button("Copy my wording"), undefined);
    assert.equal(view().button("Save to draft"), undefined);
    assert.equal(view().editor.value, wording);
    assert.deepEqual(view().browser.clipboardWrites, []);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An unsuccessful version check keeps recovery available and preserves the warning",
  async (s) => {
    const view = await ambiguousReview(s, "use");
    const saved = structuredClone(s.saved);
    s.saved.revision++;
    await view().button("Check saved version").onClick();
    assert.equal(view().editor.value, personalCopy);
    await view().button("Copy my wording").onClick();
    assert.deepEqual(view().browser.clipboardWrites, [personalCopy]);
    assert.equal(s.writes.length, 1);
    assertPrivateOnly(s, saved.published);
    expectExitWarning(view, true);
  },
);
check(
  "A version check in progress blocks a stale click on the copy control",
  async (s) => {
    const view = await ambiguousReview(s, "scan");
    const stale = view().button("Copy my wording");
    const verification = view().button("Check saved version").onClick();
    assert.equal(view().button("Copy my wording").disabled, true);
    await stale.onClick();
    await verification;
    assert.deepEqual(view().browser.clipboardWrites, []);
    assert.equal(view().button("Copy my wording"), undefined);
    assert.equal(s.writes.length, 1);
  },
);

// M13. The real proposal validator must accept the adjusted text before
// the editor can offer it. The preview itself has no network or storage step.
const pasted = "  Kitchen  brush \t\r\n \n for daily\tuse.  ";
const joinedText = "Kitchen  brush for daily use.";
for (const tactic of generatedTactics) {
  check(
    tactic +
      " previews one line, restores pasted wording exactly, then saves only with new approval",
    async (s) => {
      const expectedLine =
        tactic === "search" ? "Kitchen brush for daily use." : joinedText;
      const prior = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const { requests, slot } = installGenerators(s, tactic);
      const view = await openDialog(s.target);
      if (tactic === "social")
        view().post.onChange({ target: { value: String(slot) } });
      const reads = s.stockReads.length;
      view().editor.onChange({ target: { value: personalCopy } });
      view().confirmation.onChange({ target: { checked: true } });
      view().editor.onChange({ target: { value: pasted } });
      assert.equal(view().singleLinePreview, expectedLine);
      assert.equal(view().editor.value, pasted);
      assert.equal(view().confirmation, undefined);
      assert.equal(view().button("Use one line").type, "button");
      view().button("Use one line").onClick();
      assert.equal(view().editor.value, expectedLine);
      assert.equal(view().confirmation.checked, false);
      assert.equal(view().button("Undo AI suggestion"), undefined);
      view().confirmation.onChange({ target: { checked: true } });
      view().button("Undo formatting").onClick();
      assert.equal(view().editor.value, pasted);
      assert.equal(view().confirmation, undefined);
      assert.equal(view().singleLinePreview, expectedLine);
      assert.equal(view().button("Undo formatting"), undefined);
      view().button("Use one line").onClick();
      const save = tactic === "social" ? "Save caption" : "Save to draft";
      assert.equal(view().button(save).disabled, true);
      await view().button(save).onClick();
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(requests, []);
      assert.deepEqual(s.writes, []);
      assert.deepEqual(s.saved, prior);
      assert.deepEqual(s.calendar, posts);
      assert.deepEqual(view().browser.clipboardWrites, []);
      assert.equal(view().browser.clipboardReads, 0);
      expectExitWarning(view, true);
      view().confirmation.onChange({ target: { checked: true } });
      await view().button(save).onClick();
      assert.equal(view().button("Undo formatting"), undefined);
      assert.equal(s.writes.length, 1);
      const result = await previewOptimization({
        ...s.target,
        revision: s.saved.revision,
      });
      assert.equal(previous(result.snapshot, slot), expectedLine);
      if (tactic === "social") {
        posts[slot].caption = expectedLine;
        assert.deepEqual(s.calendar, posts);
        assert.deepEqual(s.saved.draft, prior.draft);
      } else assert.deepEqual(s.calendar, posts);
      assertPrivateOnly(s, prior.published);
      expectExitWarning(view, false);
    },
  );
}
for (const [label, value, expected] of [
  ["a trailing line break", "Brush for the sink.\n", "Brush for the sink."],
  ["tabs only", "Brush\t\tand tray", "Brush and tray"],
  ["Arabic, Malayalam and emoji", "  مطبخ  🧽\n അടുക്കള  ", "مطبخ  🧽 അടുക്കള"],
  ["a blank paragraph", "First.\r\n  \r\nSecond.", "First. Second."],
]) {
  check(
    "Single-line preview handles " + label + " without changing the original",
    async (s) => {
      const view = await openDialog(s.target);
      view().editor.onChange({ target: { value } });
      assert.equal(view().singleLinePreview, expected);
      assert.equal(view().editor.value, value);
      view().button("Use one line").onClick();
      assert.equal(view().editor.value, expected);
      view().button("Undo formatting").onClick();
      assert.equal(view().editor.value, value);
      assert.deepEqual(s.writes, []);
    },
  );
}
check(
  "Joining lines cannot bypass links, markup, payment, checkout, discount or blank-text checks",
  async (s) => {
    const view = await openDialog(s.target);
    for (const value of [
      "Buy\nnow",
      "Free\tshipping",
      "Try\ncheckout",
      "New\n£12",
      "See\nwww.example.test",
      "<i>\nBrush</i>",
      "Payment\nlink",
      "Discount\tcode",
      "Bad\ntext\u0000",
      " \r\n \t ",
    ]) {
      view().editor.onChange({ target: { value } });
      assert.equal(view().singleLinePreview, undefined, value);
      assert.equal(view().button("Use one line"), undefined, value);
      assert.equal(view().confirmation, undefined, value);
      assert.equal(view().editor.value, value);
    }
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An overlong search suggestion stays unavailable and text is never truncated by the formatter",
  async (s) => {
    s.target.tactic = "search";
    const view = await openDialog(s.target);
    const value = "x".repeat(159) + "\nend";
    view().editor.onChange({ target: { value } });
    assert.equal(view().editor.value, value);
    assert.equal(view().button("Use one line"), undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A paste equivalent to the saved product wording does not offer a no-op change",
  async (s) => {
    const { snapshot } = await previewOptimization(s.target);
    const view = await openDialog(s.target);
    const value = previous(snapshot, 0).replace(" ", "\n");
    assert.ok(value.includes("\n"));
    view().editor.onChange({ target: { value } });
    assert.equal(view().button("Use one line"), undefined);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Typing after formatting retires the original and leaves ordinary spaces alone",
  async (s) => {
    const view = await openDialog(s.target);
    view().editor.onChange({ target: { value: pasted } });
    view().button("Use one line").onClick();
    for (const value of ["A  new  brush", joinedText]) {
      view().editor.onChange({ target: { value } });
      assert.equal(view().button("Use one line"), undefined);
      assert.equal(view().button("Undo formatting"), undefined);
      assert.equal(view().editor.value, value);
    }
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A changed company or revision cannot offer the original formatting controls",
  async (s) => {
    const view = await openDialog(s.target);
    view().editor.onChange({ target: { value: pasted } });
    const ctx = view().context;
    ctx.scope = "other:company";
    assert.equal(view().button("Use one line"), undefined);
    ctx.scope = s.target.scope;
    view().button("Use one line").onClick();
    ctx.revision++;
    assert.equal(view().button("Undo formatting"), undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Staying in review preserves formatting undo while changing posts discards it",
  async (s) => {
    s.target.tactic = "social";
    const view = await openDialog(s.target);
    view().editor.onChange({ target: { value: pasted } });
    view().button("Use one line").onClick();
    view().post.onChange({ target: { value: "2" } });
    view().button("Stay in review").onClick();
    assert.equal(view().editor.value, joinedText);
    assert.ok(view().button("Undo formatting"));
    view().post.onChange({ target: { value: "2" } });
    view().button("Discard and switch post").onClick();
    assert.equal(view().post.value, 2);
    assert.equal(view().button("Undo formatting"), undefined);
    assert.equal(view().singleLinePreview, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Keeping an AI comparison preserves local formatting undo without mixing the two options",
  async (s) => {
    const { requests } = installGenerators(s, "scan");
    const view = await openDialog(s.target);
    view().editor.onChange({ target: { value: pasted } });
    view().button("Use one line").onClick();
    await view().button("Suggest with AI").onClick();
    assert.equal(view().choice.current, joinedText);
    assert.equal(view().button("Undo formatting"), undefined);
    view().choice.onChoose(false);
    view().button("Undo formatting").onClick();
    assert.equal(view().editor.value, pasted);
    assert.equal(requests.length, 1);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A failed save recovers the approved single-line wording only on a copy click",
  async (s) => {
    const view = await openDialog(s.target);
    view().editor.onChange({ target: { value: pasted } });
    view().button("Use one line").onClick();
    s.lostResponse = true;
    view().confirmation.onChange({ target: { checked: true } });
    await view().button("Save to draft").onClick();
    assert.deepEqual(view().browser.clipboardWrites, []);
    await view().button("Copy my wording").onClick();
    assert.deepEqual(view().browser.clipboardWrites, [joinedText]);
    assert.equal(s.writes.length, 1);
  },
);

// M14. Exercise controlled textarea changes, server limits, and synthetic
// selection offsets. The harness does not read a real system clipboard.
const { limits: saveLimits } = await import(source("lib/optimization-edit.ts"));
for (const tactic of generatedTactics) {
  check(
    tactic +
      " preserves over-limit input locally, selects the ending and requires new approval after shortening",
    async (s) => {
      const original = structuredClone(s.saved);
      const calendar = structuredClone(s.calendar);
      const { requests, slot } = installGenerators(s, tactic);
      const view = await openDialog(s.target);
      if (tactic === "social")
        view().post.onChange({ target: { value: String(slot) } });
      const limit = saveLimits[tactic];
      const exact = "x".repeat(limit);
      const value = exact + " surplus";
      const reads = s.stockReads.length;
      view().editor.onChange({ target: { value: exact } });
      view().confirmation.onChange({ target: { checked: true } });
      assert.equal(view().editor.maxLength, undefined);
      view().editor.onChange({ target: { value } });
      assert.equal(view().editor.value, value);
      assert.equal(view().editor["aria-invalid"], true);
      assert.ok(
        view().messages.some((msg) =>
          String(msg).includes(limit + " characters"),
        ),
      );
      assert.equal(view().confirmation, undefined);
      assert.equal(view().button("Suggest with AI").disabled, true);
      await view().button("Suggest with AI").onClick();
      assert.equal(view().button("Select excess text").type, "button");
      view().button("Select excess text").onClick();
      assert.deepEqual(view().browser.ranges, [
        { start: limit, end: value.length, direction: "forward" },
      ]);
      assert.equal(view().editor.value, value);
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(s.saved, original);
      assert.deepEqual(s.calendar, calendar);
      assert.deepEqual(s.writes, []);
      assert.deepEqual(requests, []);
      assert.equal(view().browser.clipboardReads, 0);
      assert.deepEqual(view().browser.clipboardWrites, []);
      expectExitWarning(view, true);
      view().editor.onChange({ target: { value: exact } });
      assert.equal(view().editor["aria-invalid"], undefined);
      assert.equal(view().button("Select excess text"), undefined);
      assert.equal(view().confirmation.checked, false);
      const save = tactic === "social" ? "Save caption" : "Save to draft";
      assert.equal(view().button(save).disabled, true);
      view().confirmation.onChange({ target: { checked: true } });
      await view().button(save).onClick();
      assert.equal(s.writes.length, 1);
      const { snapshot } = await previewOptimization({
        ...s.target,
        revision: s.saved.revision,
      });
      assert.equal(previous(snapshot, slot), exact);
      assertPrivateOnly(s, original.published);
    },
  );
}
for (const [label, cluster] of [
  ["emoji", "🧽"],
  ["combined accents", "a\u0301"],
  ["joined emoji", "👩🏾‍💻"],
  ["Malayalam", "കി"],
  ["regional indicators", "🇮🇳"],
]) {
  check(
    "Excess selection keeps " +
      label +
      " together at the search description boundary",
    async (s) => {
      s.target.tactic = "search";
      const view = await openDialog(s.target);
      const prefix = "x".repeat(saveLimits.search - 1);
      const value = prefix + cluster + "end";
      view().editor.onChange({ target: { value } });
      view().button("Select excess text").onClick();
      const [{ start, end }] = view().browser.ranges;
      assert.equal(start, prefix.length);
      assert.equal(value.slice(start, end), cluster + "end");
      assert.equal(view().editor.value, value);
      assert.deepEqual(s.writes, []);
    },
  );
}
check(
  "The editing limit keeps 4,000 units intact and rejects the entire next edit",
  async (s) => {
    const view = await openDialog(s.target);
    const value = "🧽".repeat(2000);
    view().editor.onChange({ target: { value } });
    assert.equal(view().editor.value, value);
    view().editor.onChange({ target: { value: "x".repeat(4001) } });
    assert.equal(view().editor.value, value);
    assert.match(view().alerts.join(" "), /previous wording is unchanged/);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Rejected large paste clears earlier approval and leaves a valid prior edit untouched",
  async (s) => {
    const view = await openDialog(s.target);
    view().editor.onChange({ target: { value: personalCopy } });
    view().confirmation.onChange({ target: { checked: true } });
    view().editor.onChange({ target: { value: "y".repeat(5000) } });
    assert.equal(view().editor.value, personalCopy);
    assert.equal(view().confirmation.checked, false);
    assert.equal(view().button("Save to draft").disabled, true);
    assert.ok(view().alerts.length);
    view().editor.onChange({ target: { value: "Fresh wording." } });
    assert.deepEqual(view().alerts, []);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A long multiline paste that fits after joining is reversible and cannot save unapproved",
  async (s) => {
    s.target.tactic = "search";
    const view = await openDialog(s.target);
    const value = "Kitchen" + "\n".repeat(300) + "brush";
    view().editor.onChange({ target: { value } });
    assert.equal(view().singleLinePreview, "Kitchen brush");
    assert.equal(view().confirmation, undefined);
    view().button("Use one line").onClick();
    assert.equal(view().editor.value, "Kitchen brush");
    assert.equal(view().confirmation.checked, false);
    view().button("Undo formatting").onClick();
    assert.equal(view().editor.value, value);
    assert.equal(view().confirmation, undefined);
    assert.ok(view().button("Select excess text"));
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An oversized caption survives Stay and clears on explicitly switching posts",
  async (s) => {
    s.target.tactic = "social";
    const view = await openDialog(s.target);
    const value = "a".repeat(300);
    view().editor.onChange({ target: { value } });
    view().post.onChange({ target: { value: "2" } });
    expectWarning(view, "Discard and switch post");
    view().button("Stay in review").onClick();
    assert.equal(view().editor.value, value);
    view().post.onChange({ target: { value: "2" } });
    view().button("Discard and switch post").onClick();
    assert.equal(view().post.value, 2);
    assert.notEqual(view().editor.value, value);
    assert.equal(view().button("Select excess text"), undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A stale company or revision cannot invoke excess selection from an older render",
  async (s) => {
    const view = await openDialog(s.target);
    view().editor.onChange({ target: { value: "x".repeat(1000) } });
    const stale = view().button("Select excess text");
    view().context.revision++;
    assert.equal(view().button("Select excess text"), undefined);
    stale.onClick();
    assert.deepEqual(view().browser.ranges, []);
    assert.deepEqual(s.writes, []);
  },
);

// M15. Keep the exact opening sentences and show the exact omitted ending.
// Running these handlers uses the actual proposal rules and synthetic actions.
function longWording(tactic) {
  const kept = "A kitchen brush for daily use. Rinse it thoroughly.";
  const omitted =
    " Warning: keep away from heat. " +
    "Important handling details ".repeat(Math.ceil(saveLimits[tactic] / 20)) +
    ".";
  return { kept, omitted, value: kept + omitted };
}
for (const tactic of generatedTactics) {
  check(
    tactic +
      " previews every omitted character, restores the full original, then saves the approved prefix only",
    async (s) => {
      const initial = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const { requests, slot } = installGenerators(s, tactic);
      const view = await openDialog(s.target);
      if (tactic === "social")
        view().post.onChange({ target: { value: String(slot) } });
      const reads = s.stockReads.length;
      const kept = "A kitchen brush for daily use. Rinse it thoroughly.";
      const omitted =
        " Warning: " +
        "Important handling details ".repeat(
          Math.ceil(saveLimits[tactic] / 20),
        ) +
        ".";
      const value = kept + omitted;
      view().editor.onChange({ target: { value } });
      assert.equal(view().kept, kept);
      assert.equal(view().omitted, omitted);
      assert.equal(view().kept + view().omitted, value);
      assert.equal(view().editor.value, value);
      assert.equal(view().confirmation, undefined);
      assert.equal(view().button("Use shorter wording").type, "button");
      view().button("Use shorter wording").onClick();
      assert.equal(view().editor.value, kept);
      assert.equal(view().button("Undo AI suggestion"), undefined);
      assert.equal(view().button("Undo formatting"), undefined);
      assert.equal(view().confirmation.checked, false);
      view().confirmation.onChange({ target: { checked: true } });
      view().button("Undo shortening").onClick();
      assert.equal(view().editor.value, value);
      assert.equal(view().confirmation, undefined);
      assert.equal(view().button("Undo shortening"), undefined);
      assert.equal(view().omitted, omitted);
      view().button("Use shorter wording").onClick();
      const save = tactic === "social" ? "Save caption" : "Save to draft";
      assert.equal(view().button(save).disabled, true);
      await view().button(save).onClick();
      assert.deepEqual(s.writes, []);
      assert.deepEqual(s.saved, initial);
      assert.deepEqual(s.calendar, posts);
      assert.deepEqual(requests, []);
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(view().browser.clipboardWrites, []);
      assert.equal(view().browser.clipboardReads, 0);
      expectExitWarning(view, true);
      view().confirmation.onChange({ target: { checked: true } });
      await view().button(save).onClick();
      assert.equal(s.writes.length, 1);
      const { snapshot } = await previewOptimization({
        ...s.target,
        revision: s.saved.revision,
      });
      assert.equal(previous(snapshot, slot), kept);
      if (tactic === "social") {
        posts[slot].caption = kept;
        assert.deepEqual(s.calendar, posts);
      } else assert.deepEqual(s.calendar, posts);
      assert.equal(view().button("Undo shortening"), undefined);
      assertPrivateOnly(s, initial.published);
      expectExitWarning(view, false);
    },
  );
}
check(
  "A rejected opening paragraph cannot be offered as valid shorter wording",
  async (s) => {
    s.target.tactic = "search";
    const view = await openDialog(s.target);
    for (const opening of [
      "Buy now.",
      "Visit www.example.test today.",
      "Price £12.",
      "Checkout now.",
      "<i>Good brush</i>.",
      "Get a discount.",
    ]) {
      const value = opening + " More details " + "x".repeat(200) + ".";
      view().editor.onChange({ target: { value } });
      assert.equal(view().button("Use shorter wording"), undefined);
      assert.equal(view().confirmation, undefined);
      assert.equal(view().editor.value, value);
    }
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A lossless single-line adjustment takes priority over dropping a sentence",
  async (s) => {
    s.target.tactic = "search";
    const view = await openDialog(s.target);
    view().editor.onChange({
      target: {
        value: "First sentence." + "\n".repeat(220) + "Second sentence.",
      },
    });
    assert.equal(view().singleLinePreview, "First sentence. Second sentence.");
    assert.equal(view().button("Use shorter wording"), undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An overlong first sentence stays intact for manual editing",
  async (s) => {
    s.target.tactic = "search";
    const view = await openDialog(s.target);
    const value = "Long sentence " + "a".repeat(185) + ". Next sentence.";
    view().editor.onChange({ target: { value } });
    assert.equal(view().button("Use shorter wording"), undefined);
    assert.ok(view().button("Select excess text"));
    assert.equal(view().editor.value, value);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Changing the review revision retires sentence adjustment and undo",
  async (s) => {
    s.target.tactic = "search";
    const view = await openDialog(s.target);
    const { value } = longWording("search");
    view().editor.onChange({ target: { value } });
    const stale = view().button("Use shorter wording");
    view().context.revision++;
    assert.equal(view().button("Use shorter wording"), undefined);
    stale.onClick();
    assert.equal(view().editor.value, value);
    view().context.revision--;
    view().button("Use shorter wording").onClick();
    view().context.revision++;
    assert.equal(view().button("Undo shortening"), undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "The original long caption stays with its post only until explicit discard",
  async (s) => {
    s.target.tactic = "social";
    const view = await openDialog(s.target);
    const { value } = longWording("social");
    view().editor.onChange({ target: { value } });
    view().button("Use shorter wording").onClick();
    view().post.onChange({ target: { value: "2" } });
    view().button("Stay in review").onClick();
    assert.ok(view().button("Undo shortening"));
    view().post.onChange({ target: { value: "2" } });
    view().button("Discard and switch post").onClick();
    assert.equal(view().button("Undo shortening"), undefined);
    assert.equal(view().omitted, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A new manual edit after shortening replaces the one-step undo",
  async (s) => {
    const view = await openDialog(s.target);
    const { value } = longWording("scan");
    view().editor.onChange({ target: { value } });
    view().button("Use shorter wording").onClick();
    view().editor.onChange({ target: { value: personalCopy } });
    assert.equal(view().button("Undo shortening"), undefined);
    assert.equal(view().editor.value, personalCopy);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Recovery copies only the shortened text after an unconfirmed save",
  async (s) => {
    const view = await openDialog(s.target);
    const { value } = longWording("scan");
    view().editor.onChange({ target: { value } });
    const proposed = view().kept;
    view().button("Use shorter wording").onClick();
    s.lostResponse = true;
    view().confirmation.onChange({ target: { checked: true } });
    await view().button("Save to draft").onClick();
    await view().button("Copy my wording").onClick();
    assert.deepEqual(view().browser.clipboardWrites, [proposed]);
    assert.equal(s.writes.length, 1);
  },
);

// M16. Choose complete sentences, keeping their original order. Selection
// controls are independent of the existing approval checkbox.
function sentenceFixture(tactic) {
  const opening = "An everyday kitchen brush.";
  const middle =
    "Soft bristles " +
    "and a handle ".repeat(Math.ceil(saveLimits[tactic] / 10)) +
    "for washing dishes.";
  const warning = "Keep away from heat.";
  return {
    value: [opening, middle, warning].join(" "),
    kept: opening + " " + warning,
    warning,
  };
}
function chooseRow(view, index, checked = true) {
  view().sentenceInputs[index].onChange({ target: { checked } });
}
function openPicker(view, value) {
  view().editor.onChange({ target: { value } });
  const button = view().button("Choose sentences");
  assert.equal(button["aria-expanded"], false);
  button.onClick();
  assert.equal(
    view().button("Cancel sentence selection")["aria-expanded"],
    true,
  );
  assert.equal(view().confirmation, undefined);
  assert.equal(view().button("Use selected sentences").disabled, true);
}
for (const tactic of generatedTactics) {
  check(
    tactic +
      " keeps a later warning in source order, restores the original, and saves only after approval",
    async (s) => {
      const initial = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const { requests, slot } = installGenerators(s, tactic);
      const view = await openDialog(s.target);
      if (tactic === "social")
        view().post.onChange({ target: { value: String(slot) } });
      const { value, kept, warning } = sentenceFixture(tactic);
      const reads = s.stockReads.length;
      openPicker(view, value);
      assert.equal(view().sentenceInputs.length, 3);
      assert.equal(view().button("Use shorter wording"), undefined);
      chooseRow(view, 2);
      assert.equal(view().selectedText, warning);
      chooseRow(view, 0);
      assert.equal(view().selectedText, kept);
      assert.equal(view().editor.value, value);
      assert.equal(view().confirmation, undefined);
      chooseRow(view, 1);
      assert.equal(view().selectedText, value);
      assert.equal(view().button("Use selected sentences").disabled, true);
      assert.match(view().messages.join(" "), /Too long/);
      view().button("Use selected sentences").onClick();
      assert.equal(view().editor.value, value);
      chooseRow(view, 1, false);
      view().button("Use selected sentences").onClick();
      assert.equal(view().editor.value, kept);
      assert.equal(view().confirmation.checked, false);
      view().confirmation.onChange({ target: { checked: true } });
      view().button("Undo shortening").onClick();
      assert.equal(view().editor.value, value);
      assert.equal(view().sentenceInputs.length, 0);
      assert.equal(view().confirmation, undefined);
      view().button("Choose sentences").onClick();
      chooseRow(view, 0);
      chooseRow(view, 2);
      view().button("Use selected sentences").onClick();
      const save = tactic === "social" ? "Save caption" : "Save to draft";
      assert.equal(view().button(save).disabled, true);
      await view().button(save).onClick();
      assert.deepEqual(s.writes, []);
      assert.deepEqual(requests, []);
      assert.deepEqual(view().browser.clipboardWrites, []);
      assert.equal(view().browser.clipboardReads, 0);
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(s.saved, initial);
      assert.deepEqual(s.calendar, posts);
      expectExitWarning(view, true);
      view().confirmation.onChange({ target: { checked: true } });
      await view().button(save).onClick();
      assert.equal(s.writes.length, 1);
      const { snapshot } = await previewOptimization({
        ...s.target,
        revision: s.saved.revision,
      });
      assert.equal(previous(snapshot, slot), kept);
      if (tactic === "social") {
        posts[slot].caption = kept;
        assert.deepEqual(s.calendar, posts);
      }
      assertPrivateOnly(s, initial.published);
      expectExitWarning(view, false);
    },
  );
}
check(
  "Cancelling sentence selection returns to the untouched original and the default preview",
  async (s) => {
    const view = await openDialog(s.target);
    const { value } = sentenceFixture("scan");
    openPicker(view, value);
    chooseRow(view, 2);
    view().button("Cancel sentence selection").onClick();
    assert.equal(view().editor.value, value);
    assert.equal(view().selectedText, undefined);
    assert.ok(view().button("Use shorter wording"));
    view().button("Choose sentences").onClick();
    assert.ok(view().sentenceInputs.every((row) => row.checked === false));
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Typing different wording clears every selected index even when the same text returns",
  async (s) => {
    const view = await openDialog(s.target);
    const { value } = sentenceFixture("scan");
    openPicker(view, value);
    chooseRow(view, 2);
    view().editor.onChange({ target: { value: personalCopy } });
    assert.equal(view().sentenceInputs.length, 0);
    openPicker(view, value);
    assert.equal(view().selectedText, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A post switch keeps choices on Stay and clears them on confirmed discard",
  async (s) => {
    s.target.tactic = "social";
    const view = await openDialog(s.target);
    const { value, warning } = sentenceFixture("social");
    openPicker(view, value);
    chooseRow(view, 2);
    view().post.onChange({ target: { value: "2" } });
    view().button("Stay in review").onClick();
    assert.equal(view().selectedText, warning);
    view().post.onChange({ target: { value: "2" } });
    view().button("Discard and switch post").onClick();
    assert.equal(view().post.value, 2);
    assert.equal(view().selectedText, undefined);
    assert.equal(view().sentenceInputs.length, 0);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A stale draft prevents a sentence selection from entering the editor",
  async (s) => {
    const view = await openDialog(s.target);
    const { value } = sentenceFixture("scan");
    openPicker(view, value);
    chooseRow(view, 2);
    const stale = view().button("Use selected sentences");
    view().context.revision++;
    assert.equal(view().sentenceInputs.length, 0);
    stale.onClick();
    assert.equal(view().editor.value, value);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Selected checkout language and offers stay blocked by the existing proposal rules",
  async (s) => {
    s.target.tactic = "search";
    const view = await openDialog(s.target);
    const value =
      "Checkout now. Free shipping. Buy now. A " +
      "long ".repeat(40) +
      "passage.";
    openPicker(view, value);
    for (const index of [0, 1, 2]) {
      chooseRow(view, index);
      assert.equal(view().button("Use selected sentences").disabled, true);
      view().button("Use selected sentences").onClick();
      assert.equal(view().editor.value, value);
      chooseRow(view, index, false);
    }
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A later valid sentence can be kept when the opening alone exceeds the limit",
  async (s) => {
    s.target.tactic = "search";
    const view = await openDialog(s.target);
    const value =
      "The " + "long ".repeat(42) + "description. Rinse thoroughly.";
    openPicker(view, value);
    chooseRow(view, 1);
    assert.equal(view().selectedText, "Rinse thoroughly.");
    view().button("Use selected sentences").onClick();
    assert.equal(view().editor.value, "Rinse thoroughly.");
    view().button("Undo shortening").onClick();
    assert.equal(view().editor.value, value);
    assert.deepEqual(s.writes, []);
  },
);

// M17. Reopen and revise an accepted sentence selection without losing the
// full original, carrying approval forward or involving external services.
async function initialShortening(s, tactic, indices = [0]) {
  const { requests, slot } = installGenerators(s, tactic);
  const view = await openDialog(s.target);
  if (tactic === "social")
    view().post.onChange({ target: { value: String(slot) } });
  const fixture = sentenceFixture(tactic);
  openPicker(view, fixture.value);
  for (const index of indices) chooseRow(view, index);
  view().button("Use selected sentences").onClick();
  return { view, requests, slot, ...fixture };
}
for (const tactic of generatedTactics) {
  check(
    tactic +
      " reopens exact choices, restores a later warning and saves only the newly approved result",
    async (s) => {
      const prior = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const { view, requests, slot, kept, value } = await initialShortening(
        s,
        tactic,
      );
      const reads = s.stockReads.length;
      const old = view().editor.value;
      const save = tactic === "social" ? "Save caption" : "Save to draft";
      view().confirmation.onChange({ target: { checked: true } });
      assert.equal(view().button(save).disabled, false);
      view().button("Edit sentence choices").onClick();
      assert.deepEqual(
        view().sentenceInputs.map((row) => row.checked),
        [true, false, false],
      );
      assert.equal(view().selectedText, old);
      assert.equal(view().editor.value, old);
      assert.equal(view().confirmation, undefined);
      assert.equal(view().button(save), undefined);
      assert.equal(view().button("Undo shortening"), undefined);
      assert.equal(view().button("Suggest with AI").disabled, true);
      await view().button("Suggest with AI").onClick();
      assert.equal(view().button("Use selected sentences").disabled, true);
      view().button("Use selected sentences").onClick();
      assert.equal(view().editor.value, old);
      assert.match(view().messages.join(" "), /already in the editor/);
      chooseRow(view, 2);
      assert.equal(view().selectedText, kept);
      assert.equal(view().editor.value, old);
      view().button("Use selected sentences").onClick();
      assert.equal(view().editor.value, kept);
      assert.equal(view().confirmation.checked, false);
      assert.equal(view().button(save).disabled, true);
      view().button("Edit sentence choices").onClick();
      assert.deepEqual(
        view().sentenceInputs.map((row) => row.checked),
        [true, false, true],
      );
      chooseRow(view, 0, false);
      view().button("Cancel sentence selection").onClick();
      assert.equal(view().editor.value, kept);
      assert.equal(view().confirmation.checked, false);
      view().button("Undo shortening").onClick();
      assert.equal(view().editor.value, value);
      assert.equal(view().confirmation, undefined);
      assert.equal(view().button("Edit sentence choices"), undefined);
      view().button("Choose sentences").onClick();
      chooseRow(view, 0);
      view().button("Use selected sentences").onClick();
      view().button("Edit sentence choices").onClick();
      chooseRow(view, 2);
      view().button("Use selected sentences").onClick();
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(s.saved, prior);
      assert.deepEqual(s.calendar, posts);
      assert.deepEqual(requests, []);
      assert.deepEqual(s.writes, []);
      assert.deepEqual(view().browser.clipboardWrites, []);
      assert.equal(view().browser.clipboardReads, 0);
      expectExitWarning(view, true);
      view().confirmation.onChange({ target: { checked: true } });
      await view().button(save).onClick();
      assert.equal(s.writes.length, 1);
      assert.equal(view().button("Edit sentence choices"), undefined);
      const { snapshot } = await previewOptimization({
        ...s.target,
        revision: s.saved.revision,
      });
      assert.equal(previous(snapshot, slot), kept);
      if (tactic === "social") posts[slot].caption = kept;
      assert.deepEqual(s.calendar, posts);
      assertPrivateOnly(s, prior.published);
    },
  );
}
check(
  "A duplicate sentence reopens at its original index, not the first text match",
  async (s) => {
    s.target.tactic = "search";
    const view = await openDialog(s.target);
    const value =
      "Wash gently. A " + "long ".repeat(44) + "note. Wash gently. Air dry.";
    openPicker(view, value);
    chooseRow(view, 2);
    view().button("Use selected sentences").onClick();
    view().button("Edit sentence choices").onClick();
    assert.deepEqual(
      view().sentenceInputs.map((row) => row.checked),
      [false, false, true, false],
    );
    chooseRow(view, 3);
    view().button("Use selected sentences").onClick();
    assert.equal(view().editor.value, "Wash gently. Air dry.");
    view().button("Undo shortening").onClick();
    assert.equal(view().editor.value, value);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "The shorter prefix can be reopened and revised when complete sentence rows match exactly",
  async (s) => {
    s.target.tactic = "search";
    const view = await openDialog(s.target);
    const { value, kept } = sentenceFixture("search");
    view().editor.onChange({ target: { value } });
    view().button("Use shorter wording").onClick();
    view().button("Edit sentence choices").onClick();
    assert.deepEqual(
      view().sentenceInputs.map((row) => row.checked),
      [true, false, false],
    );
    chooseRow(view, 2);
    view().button("Use selected sentences").onClick();
    assert.equal(view().editor.value, kept);
    view().button("Undo shortening").onClick();
    assert.equal(view().editor.value, value);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An ambiguous prefix with different spacing keeps normal undo without guessing indices",
  async (s) => {
    const view = await openDialog(s.target);
    const value = "Rinse gently.  Let dry. A " + "long ".repeat(175) + "note.";
    view().editor.onChange({ target: { value } });
    view().button("Use shorter wording").onClick();
    assert.equal(view().editor.value, "Rinse gently.  Let dry.");
    assert.equal(view().button("Edit sentence choices"), undefined);
    view().button("Undo shortening").onClick();
    assert.equal(view().editor.value, value);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Empty, over-limit and unchanged revisions are never accepted, and cancelling clears prior consent",
  async (s) => {
    const { view } = await initialShortening(s, "scan");
    const previous = view().editor.value;
    view().confirmation.onChange({ target: { checked: true } });
    view().button("Edit sentence choices").onClick();
    chooseRow(view, 0, false);
    assert.equal(view().button("Use selected sentences").disabled, true);
    view().button("Use selected sentences").onClick();
    chooseRow(view, 1);
    assert.equal(view().button("Use selected sentences").disabled, true);
    view().button("Use selected sentences").onClick();
    assert.equal(view().editor.value, previous);
    view().button("Cancel sentence selection").onClick();
    assert.equal(view().editor.value, previous);
    assert.equal(view().button("Save to draft").disabled, true);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Reopening cannot introduce checkout or payment instructions into a valid edit",
  async (s) => {
    s.target.tactic = "search";
    const view = await openDialog(s.target);
    const value =
      "Rinse well. Buy now. Checkout here. A " + "long ".repeat(48) + "note.";
    openPicker(view, value);
    chooseRow(view, 0);
    view().button("Use selected sentences").onClick();
    view().button("Edit sentence choices").onClick();
    for (const index of [1, 2]) {
      chooseRow(view, index);
      assert.equal(view().button("Use selected sentences").disabled, true);
      view().button("Use selected sentences").onClick();
      assert.equal(view().editor.value, "Rinse well.");
      chooseRow(view, index, false);
    }
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An in-progress revision survives Stay and cannot transfer to another post",
  async (s) => {
    const { view, kept } = await initialShortening(s, "social");
    view().button("Edit sentence choices").onClick();
    chooseRow(view, 2);
    view().post.onChange({ target: { value: "1" } });
    expectWarning(view, "Discard and switch post");
    view().button("Stay in review").onClick();
    assert.equal(view().selectedText, kept);
    view().post.onChange({ target: { value: "1" } });
    view().button("Discard and switch post").onClick();
    assert.equal(view().post.value, 1);
    assert.equal(view().selectedText, undefined);
    assert.equal(view().button("Edit sentence choices"), undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Stale revisions and changed companies cannot reopen an older sentence selection",
  async (s) => {
    const { view } = await initialShortening(s, "use");
    const reopen = view().button("Edit sentence choices");
    for (const update of [
      { revision: 100 },
      { scope: "another:company" },
      { ready: false },
    ]) {
      const ctx = view().context;
      const before = { ...ctx };
      Object.assign(ctx, update);
      assert.equal(view().button("Edit sentence choices"), undefined);
      reopen.onClick();
      assert.equal(view().sentenceInputs.length, 0);
      Object.assign(ctx, before);
      assert.equal(view().sentenceInputs.length, 0);
    }
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A new typed edit retires reopened choices and the original undo together",
  async (s) => {
    const { view } = await initialShortening(s, "intro");
    view().button("Edit sentence choices").onClick();
    chooseRow(view, 2);
    view().editor.onChange({ target: { value: personalCopy } });
    assert.equal(view().editor.value, personalCopy);
    assert.equal(view().selectedText, undefined);
    assert.equal(view().button("Edit sentence choices"), undefined);
    assert.equal(view().button("Undo shortening"), undefined);
    assert.equal(view().confirmation.checked, false);
    assert.deepEqual(s.writes, []);
  },
);

// M18. Check omitted and restored sentences through the integrated dialog.
for (const tactic of generatedTactics) {
  check(
    tactic +
      " highlights a missing warning, puts it back once and preserves the original until accepted",
    async (s) => {
      const prior = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const { requests, slot } = installGenerators(s, tactic);
      const view = await openDialog(s.target);
      if (tactic === "social")
        view().post.onChange({ target: { value: String(slot) } });
      const reads = s.stockReads.length;
      const { value, warning, kept } = sentenceFixture(tactic);
      openPicker(view, value);
      chooseRow(view, 0);
      assert.deepEqual(view().marks, [warning]);
      assert.deepEqual(view().omittedRows, [2, 1]);
      const keep = view().button("Keep sentence 3");
      assert.equal(keep.type, "button");
      keep.onClick();
      keep.onClick();
      assert.deepEqual(view().marks, []);
      assert.deepEqual(view().omittedRows, [1]);
      assert.equal(view().selectedText, kept);
      assert.equal(view().editor.value, value);
      assert.equal(view().confirmation, undefined);
      assert.deepEqual(
        view().sentenceInputs.map((n) => n.checked),
        [true, false, true],
      );
      view().button("Use selected sentences").onClick();
      assert.equal(view().editor.value, kept);
      assert.deepEqual(view().omittedRows, [1]);
      assert.equal(view().button("Keep sentence 2"), undefined);
      assert.equal(view().confirmation.checked, false);
      view().button("Edit sentence choices").onClick();
      chooseRow(view, 2, false);
      assert.deepEqual(view().marks, [warning]);
      view().button("Cancel sentence selection").onClick();
      assert.equal(view().editor.value, kept);
      assert.deepEqual(view().marks, []);
      assert.equal(view().confirmation.checked, false);
      assert.deepEqual(requests, []);
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(s.saved, prior);
      assert.deepEqual(s.calendar, posts);
      assert.deepEqual(s.writes, []);
      assert.deepEqual(view().browser.clipboardWrites, []);
      assertPrivateOnly(s, prior.published);
    },
  );
}
check(
  "An accepted omission stays visible and the next revision identifies the restored row",
  async (s) => {
    const { view, warning, kept } = await initialShortening(s, "scan");
    assert.deepEqual(view().marks, [warning]);
    assert.equal(view().button("Keep sentence 3"), undefined);
    view().button("Edit sentence choices").onClick();
    view().button("Keep sentence 3").onClick();
    assert.deepEqual(view().addedRows, [2]);
    assert.equal(view().selectedText, kept);
    view().button("Use selected sentences").onClick();
    assert.deepEqual(view().addedRows, []);
    assert.deepEqual(view().marks, []);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Restoring a long omitted row blocks application while leaving the editor intact",
  async (s) => {
    const { view } = await initialShortening(s, "search");
    const before = view().editor.value;
    view().button("Edit sentence choices").onClick();
    view().button("Keep sentence 2").onClick();
    assert.equal(view().button("Use selected sentences").disabled, true);
    view().button("Use selected sentences").onClick();
    assert.equal(view().editor.value, before);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Restoring checkout or payment text never bypasses approval rules",
  async (s) => {
    s.target.tactic = "search";
    const view = await openDialog(s.target);
    const value =
      "A new brush. Checkout now. Payment here. A " +
      "long ".repeat(45) +
      "passage.";
    openPicker(view, value);
    chooseRow(view, 0);
    for (const number of [2, 3]) {
      view()
        .button("Keep sentence " + number)
        .onClick();
      assert.equal(view().button("Use selected sentences").disabled, true);
      view().button("Use selected sentences").onClick();
      assert.equal(view().editor.value, value);
      chooseRow(view, number - 1, false);
    }
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A context change disables the old omission controls without altering the choice",
  async (s) => {
    const { view } = await initialShortening(s, "intro");
    view().button("Edit sentence choices").onClick();
    const stale = view().button("Keep sentence 3");
    view().context.revision++;
    assert.equal(view().button("Keep sentence 3"), undefined);
    stale.onClick();
    view().context.revision--;
    assert.equal(view().sentenceInputs[2].checked, false);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A prefix preview identifies a possible warning in the exact omitted suffix",
  async (s) => {
    const view = await openDialog(s.target);
    const { value, warning } = sentenceFixture("scan");
    view().editor.onChange({ target: { value } });
    assert.ok(view().omitted.endsWith(warning));
    assert.ok(
      view().marks.some((message) =>
        String(message).includes("Possible warning"),
      ),
    );
    assert.equal(view().kept + view().omitted, value);
    assert.equal(view().editor.value, value);
    assert.deepEqual(s.writes, []);
  },
);

// M19. Preserve merchant-selected sentences from the Before version. The
// server still receives only a normal approved edit using the existing API.
const requiredDetail = "Keep away from heat.";
const previousText = "A brush for everyday use. " + requiredDetail;
async function withRequiredDetail(s, tactic = "scan", value = previousText) {
  const { requests, slot, responses } = installGenerators(s, tactic);
  const draft = s.saved.draft;
  if (tactic === "social") s.calendar[slot].caption = value;
  else if (tactic === "intro") draft.design.intro = value;
  else if (tactic === "search")
    draft.studio.productSeo = {
      [second.id]: { title: "", description: value },
    };
  else draft.studio.copy[second.id] = value;
  const view = await openDialog(s.target);
  if (tactic === "social")
    view().post.onChange({ target: { value: String(slot) } });
  return { view, slot, requests, responses };
}
function requireRow(view, index, checked = true) {
  view().requirements[index].onChange({ target: { checked } });
}
for (const tactic of generatedTactics) {
  check(
    tactic +
      " blocks omissions of merchant-required wording and saves a restored sentence only after fresh approval",
    async (s) => {
      const { view, slot, requests } = await withRequiredDetail(s, tactic);
      const prior = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const reads = s.stockReads.length;
      const save = tactic === "social" ? "Save caption" : "Save to draft";
      assert.equal(view().requirements.length, 2);
      view().editor.onChange({ target: { value: copy } });
      view().confirmation.onChange({ target: { checked: true } });
      requireRow(view, 1);
      assert.deepEqual(view().missing, [requiredDetail]);
      assert.equal(view().editor.value, copy);
      assert.equal(view().confirmation, undefined);
      assert.equal(view().button(save), undefined);
      assert.ok(view().requirements[1].checked);
      view().button("Restore required wording").onClick();
      assert.equal(view().editor.value, copy + " " + requiredDetail);
      assert.deepEqual(view().missing, []);
      assert.equal(view().confirmation.checked, false);
      assert.equal(view().button(save).disabled, true);
      await view().button(save).onClick();
      assert.equal(view().button("Restore required wording"), undefined);
      assert.deepEqual(s.writes, []);
      assert.deepEqual(s.saved, prior);
      assert.deepEqual(s.calendar, posts);
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(requests, []);
      assert.deepEqual(view().browser.clipboardWrites, []);
      view().confirmation.onChange({ target: { checked: true } });
      await view().button(save).onClick();
      assert.equal(s.writes.length, 1);
      assert.doesNotMatch(
        JSON.stringify(s.writes),
        /requiredSentences|requirements|data-required/,
      );
      const { snapshot } = await previewOptimization({
        ...s.target,
        revision: s.saved.revision,
      });
      assert.equal(previous(snapshot, slot), copy + " " + requiredDetail);
      if (tactic === "social")
        posts[slot].caption = copy + " " + requiredDetail;
      assert.deepEqual(s.calendar, posts);
      assertPrivateOnly(s, prior.published);
      expectExitWarning(view, false);
    },
  );
}
check(
  "A reworded, embedded or negated sentence does not satisfy an exact wording requirement",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    requireRow(view, 1);
    for (const value of [
      "Avoid heat.",
      "Never " + requiredDetail,
      "Keep away from heat!",
      "Keep away from Heat.",
      "Keep away from heat.else",
    ]) {
      view().editor.onChange({ target: { value } });
      assert.deepEqual(view().missing, [requiredDetail], value);
      assert.equal(view().confirmation, undefined);
    }
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Removing an optional requirement is deliberate and does not reuse a previous approval",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    view().editor.onChange({ target: { value: copy } });
    view().confirmation.onChange({ target: { checked: true } });
    requireRow(view, 1);
    requireRow(view, 1, false);
    assert.deepEqual(view().missing, []);
    assert.equal(view().confirmation.checked, false);
    assert.equal(view().button("Save to draft").disabled, true);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An AI replacement cannot silently drop required wording and undo restores the original edit",
  async (s) => {
    const { view, requests } = await withRequiredDetail(s);
    const local = "My description. " + requiredDetail;
    view().editor.onChange({ target: { value: local } });
    requireRow(view, 1);
    await view().button("Suggest with AI").onClick();
    view().choice.onChoose(true);
    assert.equal(view().editor.value, copy);
    assert.deepEqual(view().missing, [requiredDetail]);
    assert.equal(view().button("Save to draft"), undefined);
    view().button("Undo AI suggestion").onClick();
    assert.equal(view().editor.value, local);
    assert.deepEqual(view().missing, []);
    assert.equal(view().confirmation.checked, false);
    assert.equal(requests.length, 1);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Shortening cannot bypass requirements, including when the original wording is later reselected",
  async (s) => {
    const { view } = await withRequiredDetail(s, "search");
    requireRow(view, 1);
    const { value, kept } = sentenceFixture("search");
    openPicker(view, value);
    chooseRow(view, 0);
    view().button("Use selected sentences").onClick();
    assert.deepEqual(view().missing, [requiredDetail]);
    assert.equal(view().confirmation, undefined);
    view().button("Edit sentence choices").onClick();
    chooseRow(view, 2);
    view().button("Use selected sentences").onClick();
    assert.equal(view().editor.value, kept);
    assert.deepEqual(view().missing, []);
    assert.equal(view().confirmation.checked, false);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Restoration never truncates a long search edit to fit a required detail",
  async (s) => {
    const { view } = await withRequiredDetail(s, "search");
    const full = "x".repeat(159) + ".";
    view().editor.onChange({ target: { value: full } });
    requireRow(view, 1);
    assert.equal(view().button("Restore required wording"), undefined);
    assert.equal(view().editor.value, full);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Multiple required details restore in source order and never repeat existing wording",
  async (s) => {
    const { view } = await withRequiredDetail(
      s,
      "scan",
      "Only use indoors. Hand wash. Let dry.",
    );
    view().editor.onChange({ target: { value: "New product. Hand wash." } });
    requireRow(view, 2);
    requireRow(view, 1);
    requireRow(view, 0);
    assert.deepEqual(view().missing, ["Only use indoors.", "Let dry."]);
    view().button("Restore required wording").onClick();
    assert.equal(
      view().editor.value,
      "New product. Hand wash. Only use indoors. Let dry.",
    );
    assert.equal(view().confirmation.checked, false);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A product requirement stays through a cancelled post switch and clears after discard",
  async (s) => {
    const { view } = await withRequiredDetail(s, "social");
    requireRow(view, 1);
    expectExitWarning(view, true);
    view().post.onChange({ target: { value: "1" } });
    expectWarning(view, "Discard and switch post");
    view().button("Stay in review").onClick();
    assert.equal(view().requirements[1].checked, true);
    view().post.onChange({ target: { value: "1" } });
    view().button("Discard and switch post").onClick();
    assert.ok(view().requirements.every((row) => !row.checked));
    assert.deepEqual(view().missing, []);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A stale company cannot insert previously selected wording",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    view().editor.onChange({ target: { value: copy } });
    requireRow(view, 1);
    const stale = view().button("Restore required wording");
    view().context.scope = "other:merchant";
    stale.onClick();
    assert.equal(view().editor.value, copy);
    assert.equal(view().requirements.length, 0);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A required sentence cannot override checkout or pricing restrictions",
  async (s) => {
    const { view } = await withRequiredDetail(
      s,
      "scan",
      "Kitchen brush. Checkout now.",
    );
    view().editor.onChange({ target: { value: copy } });
    requireRow(view, 1);
    assert.equal(view().button("Restore required wording"), undefined);
    view().editor.onChange({ target: { value: copy + " Checkout now." } });
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);

// M20. Navigation must preserve current approval and select exactly the
// highlighted text, without issuing any AI, clipboard, read or write request.
for (const tactic of generatedTactics) {
  check(
    tactic +
      " locates each repeated required sentence at its exact editor offset without changing the proposal",
    async (s) => {
      const { view, requests } = await withRequiredDetail(s, tactic);
      const value =
        "  Intro 🧽. " +
        requiredDetail +
        " Other wording. " +
        requiredDetail +
        "  ";
      const previous = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const reads = s.stockReads.length;
      view().editor.onChange({ target: { value } });
      requireRow(view, 1);
      assert.deepEqual(
        view().placement.map((mark) => mark.text),
        [requiredDetail, requiredDetail],
      );
      assert.equal(view().confirmation.checked, false);
      view().confirmation.onChange({ target: { checked: true } });
      const first = value.indexOf(requiredDetail);
      const secondPosition = value.lastIndexOf(requiredDetail);
      for (const [i, start] of [first, secondPosition, first].entries()) {
        view()
          .button(i === 0 ? "Select first match" : "Select next match")
          .onClick();
        const selection = view().browser.ranges.at(-1);
        assert.deepEqual(selection, {
          start,
          end: start + requiredDetail.length,
          direction: "forward",
        });
        assert.equal(
          value.slice(selection.start, selection.end),
          requiredDetail,
        );
        assert.deepEqual(
          view().placement.map((mark) => mark.current),
          i === 1 ? [false, true] : [true, false],
        );
        assert.ok(
          view().messages.some((message) =>
            String(message).endsWith(i === 1 ? "Sentence 4" : "Sentence 2"),
          ),
        );
        assert.equal(view().editor.value, value);
        assert.equal(view().confirmation.checked, true);
      }
      assert.deepEqual(s.saved, previous);
      assert.deepEqual(s.calendar, posts);
      assert.deepEqual(s.writes, []);
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(requests, []);
      assert.deepEqual(view().browser.clipboardWrites, []);
      assert.equal(view().browser.clipboardReads, 0);
      assertPrivateOnly(s, previous.published);
    },
  );
}
check(
  "A present requirement can be located while a second omission still blocks approval",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    view().editor.onChange({ target: { value: "Revised. " + requiredDetail } });
    requireRow(view, 0);
    requireRow(view, 1);
    assert.equal(view().missing.length, 1);
    assert.equal(view().confirmation, undefined);
    view().button("Select in editor").onClick();
    assert.equal(view().placement[0].text, requiredDetail);
    assert.equal(view().confirmation, undefined);
    view().button("Restore required wording").onClick();
    assert.equal(view().placement.length, 2);
    assert.ok(view().placement.every((mark) => !mark.current));
    assert.equal(view().confirmation.checked, false);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Changing text prevents a stale location jump and recomputes the new position",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    view().editor.onChange({ target: { value: copy + " " + requiredDetail } });
    requireRow(view, 1);
    const stale = view().button("Select in editor");
    view().editor.onChange({ target: { value: requiredDetail + " " + copy } });
    assert.equal(view().placement[0].current, false);
    stale.onClick();
    assert.deepEqual(view().browser.ranges, []);
    view().button("Select in editor").onClick();
    assert.equal(view().browser.ranges[0].start, 0);
    requireRow(view, 1, false);
    assert.equal(view().button("Select in editor"), undefined);
    assert.deepEqual(view().placement, []);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A changed company cannot select a previous merchant’s text",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    view().editor.onChange({ target: { value: copy + " " + requiredDetail } });
    requireRow(view, 1);
    const old = view().button("Select in editor");
    view().context.scope = "other:org";
    old.onClick();
    assert.equal(view().placement.length, 0);
    assert.deepEqual(view().browser.ranges, []);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "AI replacement and undo remove and restore the placement without preserving a stale cursor",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    view().editor.onChange({
      target: { value: "My description. " + requiredDetail },
    });
    requireRow(view, 1);
    view().button("Select in editor").onClick();
    await view().button("Suggest with AI").onClick();
    assert.equal(view().placement.length, 0);
    view().choice.onChoose(true);
    assert.equal(view().placement.length, 0);
    assert.deepEqual(view().missing, [requiredDetail]);
    view().button("Undo AI suggestion").onClick();
    assert.deepEqual(view().placement, [
      { text: requiredDetail, current: false },
    ]);
    assert.equal(view().confirmation.checked, false);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A post change clears placement and navigation does not transfer to the next caption",
  async (s) => {
    const { view } = await withRequiredDetail(s, "social");
    view().editor.onChange({
      target: { value: "A caption. " + requiredDetail },
    });
    requireRow(view, 1);
    view().button("Select in editor").onClick();
    view().post.onChange({ target: { value: "1" } });
    view().button("Discard and switch post").onClick();
    assert.equal(view().post.value, 1);
    assert.deepEqual(view().placement, []);
    assert.equal(view().button("Select in editor"), undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Navigation handles line breaks in invalid wording without enabling approval",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    const value = "A heading.\n\n  " + requiredDetail + "\nMore words.";
    view().editor.onChange({ target: { value } });
    requireRow(view, 1);
    view().button("Select in editor").onClick();
    assert.equal(view().browser.ranges[0].start, value.indexOf(requiredDetail));
    assert.equal(view().confirmation, undefined);
    assert.equal(view().editor.value, value);
    assert.deepEqual(s.writes, []);
  },
);

// M21. Plan where to restore required sentences in a read-only preview.
// Each candidate is validated using the real customer proposal logic.
for (const tactic of generatedTactics) {
  check(
    tactic +
      " previews both positions without writes and saves only the separately approved, chosen text",
    async (s) => {
      const { view, slot, requests } = await withRequiredDetail(s, tactic);
      const prior = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const reads = s.stockReads.length;
      const save = tactic === "social" ? "Save caption" : "Save to draft";
      const original = "  A kitchen brush.  ";
      const atEnd = original.trim() + " " + requiredDetail;
      const atStart = requiredDetail + " " + original.trim();
      view().editor.onChange({ target: { value: original } });
      requireRow(view, 1);
      assert.equal(view().restorePreview, atEnd);
      assert.equal(view().restoredWords, requiredDetail);
      assert.equal(view().button("At end")["aria-pressed"], true);
      assert.equal(view().button("At start")["aria-pressed"], false);
      for (const position of ["At start", "At end", "At start"]) {
        const action = view().button(position);
        assert.equal(action.type, "button");
        action.onClick();
        assert.equal(
          view().restorePreview,
          position === "At start" ? atStart : atEnd,
        );
        assert.equal(view().button(position)["aria-pressed"], true);
        assert.equal(view().editor.value, original);
        assert.equal(view().button(save), undefined);
        assert.equal(view().confirmation, undefined);
        assert.deepEqual(view().missing, [requiredDetail]);
      }
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(s.writes, []);
      assert.deepEqual(s.saved, prior);
      assert.deepEqual(s.calendar, posts);
      assert.deepEqual(requests, []);
      assert.deepEqual(view().browser.clipboardWrites, []);
      assert.equal(view().browser.clipboardReads, 0);
      const preview = view().restorePreview;
      view().button("Restore required wording").onClick();
      assert.equal(view().editor.value, preview);
      assert.equal(view().restorePreview, undefined);
      assert.equal(view().button("Restore required wording"), undefined);
      assert.equal(view().confirmation.checked, false);
      assert.equal(view().button(save).disabled, true);
      await view().button(save).onClick();
      assert.deepEqual(s.writes, []);
      view().button("Select in editor").onClick();
      assert.equal(view().browser.ranges[0].start, 0);
      view().confirmation.onChange({ target: { checked: true } });
      await view().button(save).onClick();
      const { snapshot } = await previewOptimization({
        ...s.target,
        revision: s.saved.revision,
      });
      assert.equal(previous(snapshot, slot), preview);
      assert.equal(s.writes.length, 1);
      if (tactic === "social") posts[slot].caption = preview;
      assert.deepEqual(s.calendar, posts);
      assertPrivateOnly(s, prior.published);
    },
  );
}
check(
  "An unfinished editor sentence offers only a valid leading restoration",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    const original = "A brush in progress";
    view().editor.onChange({ target: { value: original } });
    requireRow(view, 1);
    assert.equal(view().restorePreview, requiredDetail + " " + original);
    assert.equal(view().button("At end"), undefined);
    assert.equal(view().button("At start"), undefined);
    const shown = view().restorePreview;
    view().button("Restore required wording").onClick();
    assert.equal(view().editor.value, shown);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An empty edit shows a single exact candidate without redundant position buttons",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    view().editor.onChange({ target: { value: "" } });
    requireRow(view, 1);
    assert.equal(view().restorePreview, requiredDetail);
    assert.equal(view().button("At end"), undefined);
    assert.equal(view().button("At start"), undefined);
    assert.equal(view().editor.value, "");
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A changed sentence requirement resets the preferred position and preserves source order",
  async (s) => {
    const { view } = await withRequiredDetail(
      s,
      "scan",
      "Only use indoors. Hand wash. Let dry.",
    );
    view().editor.onChange({
      target: { value: "Updated description. Hand wash." },
    });
    requireRow(view, 2);
    view().button("At start").onClick();
    requireRow(view, 0);
    requireRow(view, 1);
    assert.equal(view().button("At end")["aria-pressed"], true);
    assert.equal(view().restoredWords, "Only use indoors. Let dry.");
    view().button("At start").onClick();
    assert.equal(
      view().restorePreview,
      "Only use indoors. Let dry. Updated description. Hand wash.",
    );
    assert.equal(view().editor.value, "Updated description. Hand wash.");
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Revising the text resets placement and invalidates stale restore and switch handlers",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    view().editor.onChange({ target: { value: copy } });
    requireRow(view, 1);
    view().button("At start").onClick();
    const oldApply = view().button("Restore required wording");
    const oldStart = view().button("At start");
    view().editor.onChange({ target: { value: "Rewritten." } });
    assert.equal(view().restorePreview, "Rewritten. " + requiredDetail);
    oldApply.onClick();
    oldStart.onClick();
    assert.equal(view().editor.value, "Rewritten.");
    assert.equal(view().restorePreview, "Rewritten. " + requiredDetail);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Whole restorations fit the exact search limit or disappear without truncating",
  async (s) => {
    const { view } = await withRequiredDetail(s, "search");
    const exact =
      "x".repeat(saveLimits.search - requiredDetail.length - 2) + ".";
    view().editor.onChange({ target: { value: exact } });
    requireRow(view, 1);
    assert.equal(view().restorePreview.length, saveLimits.search);
    view().editor.onChange({ target: { value: "X" + exact } });
    assert.equal(view().restorePreview, undefined);
    assert.equal(view().button("Restore required wording"), undefined);
    assert.equal(view().confirmation, undefined);
    assert.equal(view().editor.value, "X" + exact);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Restricted wording cannot appear as an applicable placement",
  async (s) => {
    const { view } = await withRequiredDetail(
      s,
      "scan",
      "A brush. Checkout now.",
    );
    view().editor.onChange({ target: { value: copy } });
    requireRow(view, 1);
    assert.equal(view().restorePreview, undefined);
    assert.equal(view().button("At start"), undefined);
    assert.equal(view().button("Restore required wording"), undefined);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A stale merchant context cannot show or apply the selected preview",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    view().editor.onChange({ target: { value: copy } });
    requireRow(view, 1);
    const oldStart = view().button("At start");
    const oldRestore = view().button("Restore required wording");
    view().context.scope = "other:merchant";
    oldStart.onClick();
    oldRestore.onClick();
    assert.equal(view().restorePreview, undefined);
    assert.equal(view().editor.value, copy);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Staying in a caption keeps placement while a confirmed post switch discards it",
  async (s) => {
    const { view } = await withRequiredDetail(s, "social");
    view().editor.onChange({ target: { value: copy } });
    requireRow(view, 1);
    view().button("At start").onClick();
    view().post.onChange({ target: { value: "1" } });
    view().button("Stay in review").onClick();
    assert.equal(view().restorePreview, requiredDetail + " " + copy);
    view().post.onChange({ target: { value: "1" } });
    view().button("Discard and switch post").onClick();
    assert.equal(view().restorePreview, undefined);
    assert.equal(view().post.value, 1);
    assert.deepEqual(s.writes, []);
  },
);

// M22. Restoring a required sentence is a reversible, editor-only action.
const undoRestoration = "Undo restoration";
const redoRestoration = "Redo restoration";
function restoreDetail(view, original, first = false) {
  view().editor.onChange({ target: { value: original } });
  requireRow(view, 1);
  if (first) view().button("At start").onClick();
  const proposal = view().restorePreview;
  view().button("Restore required wording").onClick();
  assert.equal(view().editor.value, proposal);
  return proposal;
}

for (const tactic of generatedTactics) {
  check(
    tactic +
      " can undo and redo the displayed insertion twice without carrying approval or writing",
    async (s) => {
      const { view, requests, slot } = await withRequiredDetail(s, tactic);
      const original = "  A soft brush.  ";
      const saved = structuredClone(s.saved);
      const calendar = structuredClone(s.calendar);
      const reads = s.stockReads.length;
      const save = tactic === "social" ? "Save caption" : "Save to draft";
      const restored = restoreDetail(view, original, true);
      assert.equal(restored, requiredDetail + " " + original.trim());
      for (let i = 0; i < 2; i++) {
        view().confirmation.onChange({ target: { checked: true } });
        const oldSave = view().button(save);
        assert.equal(oldSave.disabled, false);
        assert.equal(view().button(undoRestoration).type, "button");
        view().button(undoRestoration).onClick();
        assert.equal(view().editor.value, original);
        assert.equal(view().restorePreview, restored);
        assert.equal(view().button("At start")["aria-pressed"], true);
        assert.equal(view().button("Restore required wording"), undefined);
        assert.equal(view().button("Undo AI suggestion"), undefined);
        assert.equal(view().button("Redo AI suggestion"), undefined);
        assert.deepEqual(view().missing, [requiredDetail]);
        assert.equal(view().confirmation, undefined);
        assert.equal(view().button(save), undefined);
        await oldSave.onClick();
        assert.deepEqual(s.writes, []);
        assert.equal(view().button(redoRestoration).type, "button");
        view().button(redoRestoration).onClick();
        assert.equal(view().editor.value, restored);
        assert.equal(view().confirmation.checked, false);
        assert.equal(view().button(save).disabled, true);
        assert.deepEqual(view().missing, []);
        assert.equal(view().button(redoRestoration), undefined);
        await oldSave.onClick();
        assert.deepEqual(s.writes, []);
      }
      assert.deepEqual(requests, []);
      assert.deepEqual(s.saved, saved);
      assert.deepEqual(s.calendar, calendar);
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(view().browser.clipboardWrites, []);
      view().confirmation.onChange({ target: { checked: true } });
      await view().button(save).onClick();
      assert.equal(s.writes.length, 1);
      assert.equal(view().button(undoRestoration), undefined);
      const { snapshot } = await previewOptimization({
        ...s.target,
        revision: s.saved.revision,
      });
      assert.equal(previous(snapshot, slot), restored);
      assertPrivateOnly(s, saved.published);
    },
  );
}
for (const raw of ["", "A brush in progress", "  🧽 Clean gently.  "]) {
  check(
    "Restoration undo preserves exact raw text " + JSON.stringify(raw),
    async (s) => {
      const { view } = await withRequiredDetail(s);
      const applied = restoreDetail(view, raw);
      view().button(undoRestoration).onClick();
      assert.equal(view().editor.value, raw);
      assert.equal(view().restorePreview, applied);
      assert.equal(view().confirmation, undefined);
      view().button(redoRestoration).onClick();
      assert.equal(view().editor.value, applied);
      assert.deepEqual(s.writes, []);
    },
  );
}
check(
  "Switching to a different placement discards redo and invalidates its old button",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    const applied = restoreDetail(view, copy);
    view().button(undoRestoration).onClick();
    const stale = view().button(redoRestoration);
    view().button("At start").onClick();
    assert.equal(view().button(redoRestoration), undefined);
    stale.onClick();
    assert.equal(view().editor.value, copy);
    assert.notEqual(view().restorePreview, applied);
    view().button("Restore required wording").onClick();
    assert.equal(view().editor.value, requiredDetail + " " + copy);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Changing a requirement ends restoration undo even when the wording stays the same",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    const applied = restoreDetail(view, copy);
    const stale = view().button(undoRestoration);
    requireRow(view, 1, false);
    requireRow(view, 1, true);
    assert.equal(view().button(undoRestoration), undefined);
    stale.onClick();
    assert.equal(view().editor.value, applied);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Changing the missing list invalidates a redo and previews the revised set",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    restoreDetail(view, copy);
    view().button(undoRestoration).onClick();
    const stale = view().button(redoRestoration);
    requireRow(view, 0);
    assert.equal(view().button(redoRestoration), undefined);
    stale.onClick();
    assert.equal(view().editor.value, copy);
    assert.equal(view().restorePreview, copy + " " + previousText);
    assert.deepEqual(s.writes, []);
  },
);
check("Retyping even the same wording ends the previous redo", async (s) => {
  const { view } = await withRequiredDetail(s);
  restoreDetail(view, copy);
  view().button(undoRestoration).onClick();
  const stale = view().button(redoRestoration);
  view().editor.onChange({ target: { value: "New text." } });
  view().editor.onChange({ target: { value: copy } });
  assert.equal(view().button(redoRestoration), undefined);
  stale.onClick();
  assert.equal(view().editor.value, copy);
  assert.deepEqual(s.writes, []);
});
check(
  "A changed merchant account blocks undo without replacing the text",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    const applied = restoreDetail(view, copy);
    const stale = view().button(undoRestoration);
    view().context.scope = "merchant:other";
    stale.onClick();
    assert.equal(view().button(undoRestoration), undefined);
    assert.equal(view().editor.value, applied);
    assert.deepEqual(s.writes, []);
  },
);
check("A revision change blocks redo even from a prior handler", async (s) => {
  const { view } = await withRequiredDetail(s);
  restoreDetail(view, copy);
  view().button(undoRestoration).onClick();
  const stale = view().button(redoRestoration);
  view().context.revision++;
  stale.onClick();
  assert.equal(view().button(redoRestoration), undefined);
  assert.equal(view().editor.value, copy);
  assert.deepEqual(s.writes, []);
});
check(
  "A post switch drops restoration history while staying keeps it",
  async (s) => {
    const { view } = await withRequiredDetail(s, "social");
    restoreDetail(view, copy);
    view().button(undoRestoration).onClick();
    view().post.onChange({ target: { value: "1" } });
    view().button("Stay in review").onClick();
    const stale = view().button(redoRestoration);
    view().post.onChange({ target: { value: "1" } });
    view().button("Discard and switch post").onClick();
    const original = view().editor.value;
    assert.equal(view().button(redoRestoration), undefined);
    stale.onClick();
    assert.equal(view().editor.value, original);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Undo returns the accepted AI text without another generation or resurrecting the older undo",
  async (s) => {
    const { view, requests } = await withRequiredDetail(s);
    view().editor.onChange({
      target: { value: "My description. " + requiredDetail },
    });
    requireRow(view, 1);
    await view().button("Suggest with AI").onClick();
    view().choice.onChoose(true);
    assert.ok(view().button("Undo AI suggestion"));
    view().button("Restore required wording").onClick();
    view().button(undoRestoration).onClick();
    assert.equal(view().editor.value, copy);
    assert.equal(view().button("Undo AI suggestion"), undefined);
    assert.equal(view().button("Redo AI suggestion"), undefined);
    assert.equal(view().confirmation, undefined);
    view().button(redoRestoration).onClick();
    assert.equal(view().editor.value, copy + " " + requiredDetail);
    assert.equal(requests.length, 1);
    assert.deepEqual(s.writes, []);
  },
);

// M23. See what changes before accepting a generated alternative.
const detailCheck = (sentence, current, suggested) => ({
  sentence,
  current,
  suggested,
});
for (const tactic of generatedTactics) {
  check(
    tactic +
      " identifies a dropped instruction before accepting the suggestion, without changing the editor",
    async (s) => {
      const { view, requests } = await withRequiredDetail(s, tactic);
      const prior = structuredClone(s.saved);
      const calendar = structuredClone(s.calendar);
      const original = "A soft brush. " + requiredDetail;
      view().editor.onChange({ target: { value: original } });
      requireRow(view, 1);
      view().confirmation.onChange({ target: { checked: true } });
      await view().button("Suggest with AI").onClick();
      const reads = s.stockReads.length;
      const suggestion = view().choice;
      assert.equal(suggestion.current, original);
      assert.equal(suggestion.suggestion, copy);
      assert.deepEqual(suggestion.checks, [
        detailCheck(requiredDetail, true, false),
      ]);
      assert.equal(view().editor.value, original);
      assert.equal(view().confirmation, undefined);
      assert.deepEqual(s.writes, []);
      suggestion.onChoose(true);
      assert.equal(view().editor.value, copy);
      assert.deepEqual(view().missing, [requiredDetail]);
      assert.equal(view().confirmation, undefined);
      assert.equal(
        view().button(tactic === "social" ? "Save caption" : "Save to draft"),
        undefined,
      );
      view().button("Undo AI suggestion").onClick();
      assert.equal(view().editor.value, original);
      assert.equal(view().confirmation.checked, false);
      assert.deepEqual(s.saved, prior);
      assert.deepEqual(s.calendar, calendar);
      assert.deepEqual(s.writes, []);
      assert.equal(requests.length, 1);
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(view().browser.clipboardWrites, []);
      assertPrivateOnly(s, prior.published);
    },
  );
}
check(
  "Comparison distinguishes requirements present only in one version and missing from both",
  async (s) => {
    const { view } = await withRequiredDetail(
      s,
      "scan",
      copy + " " + requiredDetail + " Let dry.",
    );
    view().editor.onChange({ target: { value: requiredDetail } });
    for (const i of [2, 0, 1]) requireRow(view, i);
    await view().button("Suggest with AI").onClick();
    assert.deepEqual(view().choice.checks, [
      detailCheck(copy, false, true),
      detailCheck(requiredDetail, true, false),
      detailCheck("Let dry.", false, false),
    ]);
    view().choice.onChoose(false);
    assert.equal(view().editor.value, requiredDetail);
    assert.deepEqual(view().missing, [copy, "Let dry."]);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An AI suggestion can contain a sentence that is absent from the current edit without auto-approval",
  async (s) => {
    const { view } = await withRequiredDetail(
      s,
      "scan",
      copy + " " + requiredDetail,
    );
    view().editor.onChange({ target: { value: "New description." } });
    requireRow(view, 0);
    await view().button("Suggest with AI").onClick();
    assert.deepEqual(view().choice.checks, [detailCheck(copy, false, true)]);
    view().choice.onChoose(true);
    assert.equal(view().editor.value, copy);
    assert.deepEqual(view().missing, []);
    assert.equal(view().confirmation.checked, false);
    assert.equal(view().button("Save to draft").disabled, true);
    assert.deepEqual(s.writes, []);
  },
);
check("Repeated exact sentences count once in both versions", async (s) => {
  const { view } = await withRequiredDetail(
    s,
    "scan",
    copy + " " + copy + " " + requiredDetail,
  );
  view().editor.onChange({
    target: { value: "First line. " + copy + " " + copy },
  });
  requireRow(view, 0);
  await view().button("Suggest with AI").onClick();
  assert.deepEqual(view().choice.checks, [detailCheck(copy, true, true)]);
  view().choice.onChoose(false);
  assert.equal(view().confirmation.checked, false);
  assert.deepEqual(s.writes, []);
});
check(
  "Similar words and punctuation are not accepted as a required sentence in either version",
  async (s) => {
    const variant = copy.slice(0, -1) + "!";
    const { view } = await withRequiredDetail(
      s,
      "scan",
      variant + " " + requiredDetail,
    );
    view().editor.onChange({ target: { value: "Never " + variant } });
    requireRow(view, 0);
    await view().button("Suggest with AI").onClick();
    assert.deepEqual(view().choice.checks, [
      detailCheck(variant, false, false),
    ]);
    view().choice.onChoose(true);
    assert.deepEqual(view().missing, [variant]);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An empty editor with no selected requirements shows the original comparison",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    view().editor.onChange({ target: { value: "" } });
    await view().button("Suggest with AI").onClick();
    assert.equal(view().choice.checks, undefined);
    view().choice.onChoose(false);
    assert.equal(view().editor.value, "");
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A rejected suggestion cannot be applied later through the old choice callback",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    const local = "Custom text. " + requiredDetail;
    view().editor.onChange({ target: { value: local } });
    requireRow(view, 1);
    await view().button("Suggest with AI").onClick();
    const old = view().choice;
    old.onChoose(false);
    old.onChoose(true);
    assert.equal(view().editor.value, local);
    assert.equal(view().choice, undefined);
    assert.equal(view().confirmation.checked, false);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A stale comparison cannot overwrite the merchant's edit or a later comparison for the same text",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    const local = "Custom text. " + requiredDetail;
    view().editor.onChange({ target: { value: local } });
    requireRow(view, 1);
    await view().button("Suggest with AI").onClick();
    const old = view().choice;
    view().editor.onChange({ target: { value: "New text." } });
    old.onChoose(true);
    assert.equal(view().editor.value, "New text.");
    view().editor.onChange({ target: { value: local } });
    requireRow(view, 0);
    await view().button("Suggest with AI").onClick();
    assert.equal(view().choice.checks.length, 2);
    old.onChoose(true);
    assert.equal(view().editor.value, local);
    assert.equal(view().choice.checks.length, 2);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An account switch invalidates both the comparison and a captured acceptance",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    view().editor.onChange({ target: { value: requiredDetail } });
    requireRow(view, 1);
    await view().button("Suggest with AI").onClick();
    const old = view().choice;
    view().context.scope = "other:merchant";
    old.onChoose(true);
    assert.equal(view().editor.value, requiredDetail);
    assert.equal(view().choice, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check("A pending caption comparison cannot change another post", async (s) => {
  const { view } = await withRequiredDetail(s, "social");
  view().editor.onChange({ target: { value: requiredDetail } });
  requireRow(view, 1);
  await view().button("Suggest with AI").onClick();
  const old = view().choice;
  view().post.onChange({ target: { value: "1" } });
  view().button("Discard and switch post").onClick();
  const caption = view().editor.value;
  old.onChoose(true);
  assert.equal(view().post.value, 1);
  assert.equal(view().editor.value, caption);
  assert.equal(view().choice, undefined);
  assert.deepEqual(s.writes, []);
});

// M24. Repair a generated alternative before deciding what to put in the editor.
async function compareWithOmission(
  s,
  tactic = "scan",
  original = "  Our brush.  ",
  before = previousText,
) {
  const result = await withRequiredDetail(s, tactic, before);
  const { view } = result;
  view().editor.onChange({ target: { value: original } });
  requireRow(view, 1);
  await view().button("Suggest with AI").onClick();
  return { ...result, original };
}
for (const tactic of generatedTactics) {
  check(
    tactic +
      " previews both AI repairs, undoes and redoes the selected version, and requires fresh approval for one private write",
    async (s) => {
      const { view, requests, slot, original } = await compareWithOmission(
        s,
        tactic,
      );
      const save = tactic === "social" ? "Save caption" : "Save to draft";
      const reads = s.stockReads.length;
      const prior = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const preview = view().choice.combined;
      assert.equal(preview.text, copy + " " + requiredDetail);
      assert.equal(preview.position, "end");
      assert.equal(preview.limit, saveLimits[tactic]);
      assert.equal(preview.canSwitch, true);
      preview.onPosition("start");
      const leading = view().choice.combined;
      assert.equal(leading.text, requiredDetail + " " + copy);
      assert.equal(leading.inserted, requiredDetail);
      assert.equal(leading.position, "start");
      assert.equal(view().choice.suggestion, copy);
      assert.equal(view().choice.current, original);
      assert.equal(view().editor.value, original);
      assert.equal(view().confirmation, undefined);
      assert.equal(view().button(save), undefined);
      preview.onApply();
      assert.equal(view().editor.value, original);
      assert.equal(view().choice.combined.text, leading.text);
      leading.onApply();
      assert.equal(view().choice, undefined);
      assert.equal(view().editor.value, leading.text);
      assert.deepEqual(view().missing, []);
      assert.equal(view().button(save).disabled, true);
      assert.equal(view().confirmation.checked, false);
      view().confirmation.onChange({ target: { checked: true } });
      const obsoleteSave = view().button(save);
      const obsoleteUndo = view().button("Undo AI suggestion");
      obsoleteUndo.onClick();
      assert.equal(view().editor.value, original);
      assert.deepEqual(view().missing, [requiredDetail]);
      assert.equal(view().confirmation, undefined);
      await obsoleteSave.onClick();
      assert.deepEqual(s.writes, []);
      view().button("Redo AI suggestion").onClick();
      await obsoleteSave.onClick();
      obsoleteUndo.onClick();
      assert.deepEqual(s.writes, []);
      assert.equal(view().editor.value, leading.text);
      assert.deepEqual(view().missing, []);
      assert.equal(view().confirmation.checked, false);
      await view().button(save).onClick();
      assert.deepEqual(s.writes, []);
      assert.equal(requests.length, 1);
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(s.saved, prior);
      assert.deepEqual(s.calendar, posts);
      assert.deepEqual(view().browser.clipboardWrites, []);
      view().confirmation.onChange({ target: { checked: true } });
      await view().button(save).onClick();
      assert.equal(s.writes.length, 1);
      const { snapshot } = await previewOptimization({
        ...s.target,
        revision: s.saved.revision,
      });
      assert.equal(previous(snapshot, slot), leading.text);
      if (tactic === "social") posts[slot].caption = leading.text;
      assert.deepEqual(s.calendar, posts);
      assertPrivateOnly(s, prior.published);
    },
  );
}
check(
  "The combined option adds only missing requirements in source order without duplicates",
  async (s) => {
    const { view } = await withRequiredDetail(
      s,
      "scan",
      "Use indoors. " + copy + " " + requiredDetail,
    );
    view().editor.onChange({ target: { value: "New copy." } });
    for (const i of [2, 1, 0]) requireRow(view, i);
    await view().button("Suggest with AI").onClick();
    const result = view().choice.combined;
    assert.equal(result.inserted, "Use indoors. " + requiredDetail);
    assert.equal(result.text, copy + " Use indoors. " + requiredDetail);
    result.onApply();
    assert.equal(view().editor.value, result.text);
    assert.deepEqual(view().missing, []);
    assert.deepEqual(s.writes, []);
  },
);
for (const extra of [0, 1]) {
  check(
    "A combined search description " +
      (extra
        ? "one unit too long is never truncated"
        : "at the exact limit remains applicable"),
    async (s) => {
      const detail =
        "B".repeat(saveLimits.search - copy.length - 2 + extra) + ".";
      const { view, original } = await compareWithOmission(
        s,
        "search",
        "Current.",
        "A. " + detail,
      );
      const combined = view().choice.combined;
      if (extra) {
        assert.equal(combined, undefined);
        assert.equal(view().editor.value, original);
        view().choice.onChoose(true);
        assert.equal(view().editor.value, copy);
        assert.equal(view().confirmation, undefined);
      } else {
        assert.equal(combined.text.length, saveLimits.search);
        combined.onApply();
        assert.equal(view().editor.value, copy + " " + detail);
      }
      assert.deepEqual(s.writes, []);
    },
  );
}
check(
  "Restricted checkout text never becomes an applicable AI repair",
  async (s) => {
    const { view } = await compareWithOmission(
      s,
      "scan",
      "A brush.",
      "Use indoors. Checkout now.",
    );
    assert.equal(view().choice.combined, undefined);
    assert.equal(view().choice.suggestion, copy);
    view().choice.onChoose(true);
    assert.deepEqual(view().missing, ["Checkout now."]);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "An identical current edit is never offered as a second AI choice",
  async (s) => {
    const { view } = await compareWithOmission(
      s,
      "scan",
      copy + " " + requiredDetail,
    );
    assert.equal(view().choice.combined.position, "start");
    assert.equal(view().choice.combined.canSwitch, false);
    assert.equal(view().choice.combined.text, requiredDetail + " " + copy);
    assert.deepEqual(s.writes, []);
  },
);
check("A complete AI suggestion needs no combined alternative", async (s) => {
  const { view } = await compareWithOmission(
    s,
    "scan",
    "New brush.",
    "Keep dry. " + copy,
  );
  assert.equal(view().choice.combined, undefined);
  assert.equal(view().choice.checks[0].suggested, true);
  assert.deepEqual(s.writes, []);
});
check(
  "Retaining the current wording cancels the combined preview and its callbacks",
  async (s) => {
    const { view, original } = await compareWithOmission(s);
    const old = view().choice;
    old.onChoose(false);
    old.combined.onApply();
    old.combined.onPosition("start");
    assert.equal(view().choice, undefined);
    assert.equal(view().editor.value, original);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Typing immediately invalidates a combined preview before the next render",
  async (s) => {
    const { view } = await compareWithOmission(s);
    const old = view().choice.combined;
    view().editor.onChange({ target: { value: "New edit." } });
    old.onApply();
    old.onPosition("start");
    assert.equal(view().choice, undefined);
    assert.equal(view().editor.value, "New edit.");
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A merchant switch blocks an old combined preview and placement change",
  async (s) => {
    const { view, original } = await compareWithOmission(s);
    const old = view().choice.combined;
    view().context.scope = "another:merchant";
    old.onPosition("start");
    old.onApply();
    assert.equal(view().choice, undefined);
    assert.equal(view().editor.value, original);
    assert.deepEqual(s.writes, []);
  },
);
check("Switching posts invalidates the earlier combined caption", async (s) => {
  const { view } = await compareWithOmission(s, "social");
  const old = view().choice.combined;
  view().post.onChange({ target: { value: "1" } });
  view().button("Discard and switch post").onClick();
  const current = view().editor.value;
  old.onApply();
  assert.equal(view().post.value, 1);
  assert.equal(view().editor.value, current);
  assert.equal(view().choice, undefined);
  assert.deepEqual(s.writes, []);
});

// M25. The same count applies to a proposed AI restoration and to an edit.
for (const tactic of generatedTactics) {
  check(
    tactic +
      " shows the exact overflow, updates on editing and allows the complete preview at the limit",
    async (s) => {
      const limit = saveLimits[tactic];
      const detail = "B".repeat(limit - copy.length - 1) + ".";
      const { view, requests, original } = await compareWithOmission(
        s,
        tactic,
        "Old wording.",
        "First sentence. " + detail,
      );
      const previousDraft = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const reads = s.stockReads.length;
      const warning = view().choice.lengthWarning;
      assert.ok(warning.includes(limit + 1 + " / " + limit + " · 1 over."));
      assert.ok(warning.includes(copy.length - 1 + " characters or fewer"));
      assert.equal(view().choice.combined, undefined);
      assert.equal(view().editor.value, original);
      assert.equal(view().confirmation, undefined);
      view().choice.onChoose(true);
      assert.equal(view().lengthWarning, warning);
      assert.equal(view().editor.value, copy);
      assert.equal(view().button("Restore required wording"), undefined);
      assert.equal(view().confirmation, undefined);
      view().editor.onChange({ target: { value: "  " + copy + "  " } });
      assert.equal(view().lengthWarning, warning);
      const shorter = "X".repeat(copy.length - 2) + ".";
      view().editor.onChange({ target: { value: shorter } });
      assert.equal(view().lengthWarning, undefined);
      assert.equal(view().restorePreview, shorter + " " + detail);
      assert.equal(view().restorePreview.length, limit);
      assert.equal(view().confirmation, undefined);
      view().button("Restore required wording").onClick();
      assert.equal(view().editor.value, shorter + " " + detail);
      assert.equal(view().confirmation.checked, false);
      assert.equal(requests.length, 1);
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(s.writes, []);
      assert.deepEqual(s.saved, previousDraft);
      assert.deepEqual(s.calendar, posts);
      assert.deepEqual(view().browser.clipboardWrites, []);
    },
  );
}
check(
  "Fit feedback counts only missing sentences and recomputes when a requirement changes",
  async (s) => {
    const { view } = await withRequiredDetail(
      s,
      "search",
      "Use indoors. Let dry. " + requiredDetail,
    );
    const local = "Use indoors. " + "X".repeat(136) + ".";
    view().editor.onChange({ target: { value: local } });
    requireRow(view, 0);
    requireRow(view, 2);
    const first = view().lengthWarning;
    assert.ok(
      first.includes(local.length + 1 + requiredDetail.length + " / 160"),
    );
    requireRow(view, 1);
    assert.ok(
      view().lengthWarning.includes(
        local.length + 1 + ("Let dry. " + requiredDetail).length + " / 160",
      ),
    );
    requireRow(view, 1, false);
    assert.equal(view().lengthWarning, first);
    requireRow(view, 2, false);
    assert.equal(view().lengthWarning, undefined);
    assert.equal(view().confirmation.checked, false);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A short restricted suggestion cannot masquerade as an overflow",
  async (s) => {
    const { view } = await compareWithOmission(
      s,
      "scan",
      "Current.",
      "Keep dry. Checkout now.",
    );
    assert.equal(view().choice.lengthWarning, undefined);
    assert.equal(view().choice.combined, undefined);
    view().choice.onChoose(true);
    assert.equal(view().lengthWarning, undefined);
    assert.equal(view().restorePreview, undefined);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A stale caption cannot leave another post with its length warning",
  async (s) => {
    const { view } = await withRequiredDetail(s, "social");
    view().editor.onChange({
      target: { value: "X".repeat(saveLimits.social - 1) + "." },
    });
    requireRow(view, 1);
    assert.ok(view().lengthWarning);
    view().post.onChange({ target: { value: "1" } });
    view().button("Discard and switch post").onClick();
    assert.equal(view().post.value, 1);
    assert.equal(view().lengthWarning, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Changing merchant context hides the length hint along with the stale comparison",
  async (s) => {
    const { view, original } = await compareWithOmission(
      s,
      "search",
      "Old wording.",
      "A. " + "X".repeat(133) + ".",
    );
    const old = view().choice;
    assert.ok(old.lengthWarning);
    view().context.scope = "another:merchant";
    assert.equal(view().choice, undefined);
    assert.equal(view().lengthWarning, undefined);
    old.onChoose(true);
    assert.equal(view().editor.value, original);
    assert.deepEqual(s.writes, []);
  },
);

// M26. A complete opening can leave room for the missing sentences.
const keptAI = "A soft brush. Rinse after use.";
const endingAI = " It has a compact handle.";
async function compareShorter(
  s,
  tactic = "scan",
  ending = endingAI,
  restricted = false,
  requiredEnding = false,
) {
  const limit = saveLimits[tactic];
  const lead = restricted ? "Checkout now " : "Only for ";
  const detail =
    lead + "k".repeat(limit - keptAI.length - lead.length - 2) + ".";
  const before = (requiredEnding ? ending.trim() : "Care.") + " " + detail;
  const { view, requests, responses, slot } = await withRequiredDetail(
    s,
    tactic,
    before,
  );
  const full = keptAI + ending;
  responses.intro.headline = full;
  responses.description.description = full;
  responses.search.seo.description = full;
  responses.series.series[2].caption = full;
  const original = "  Our wording.  ";
  view().editor.onChange({ target: { value: original } });
  if (requiredEnding) requireRow(view, 0);
  requireRow(view, 1);
  await view().button("Suggest with AI").onClick();
  return { view, requests, slot, original, full, detail, limit };
}
for (const tactic of generatedTactics) {
  check(
    tactic +
      " shows exact omitted AI sentences, keeps all required wording and privately saves only the separately approved version",
    async (s) => {
      const { view, requests, slot, original, full, detail, limit } =
        await compareShorter(s, tactic);
      const prior = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const reads = s.stockReads.length;
      const save = tactic === "social" ? "Save caption" : "Save to draft";
      assert.equal(view().choice.suggestion, full);
      assert.ok(view().choice.lengthWarning);
      const fallback = view().choice.combined;
      assert.equal(fallback.omitted, endingAI);
      assert.equal(fallback.text, keptAI + " " + detail);
      assert.equal(fallback.text.length, limit);
      assert.equal(fallback.inserted, detail);
      assert.equal(view().editor.value, original);
      assert.equal(view().confirmation, undefined);
      fallback.onPosition("start");
      const first = view().choice.combined;
      assert.equal(first.omitted, endingAI);
      assert.equal(first.text, detail + " " + keptAI);
      assert.equal(view().choice.suggestion, full);
      fallback.onApply();
      assert.equal(view().editor.value, original);
      first.onApply();
      assert.equal(view().editor.value, original);
      assert.equal(first.omissionReviewed, false);
      first.onReviewOmission(true);
      assert.equal(view().choice.combined.omissionReviewed, true);
      view().choice.combined.onApply();
      assert.equal(view().editor.value, first.text);
      assert.equal(view().confirmation.checked, false);
      assert.deepEqual(view().missing, []);
      view().confirmation.onChange({ target: { checked: true } });
      const previousApproval = view().button(save);
      view().button("Undo AI suggestion").onClick();
      assert.equal(view().editor.value, original);
      assert.equal(view().confirmation, undefined);
      view().button("Redo AI suggestion").onClick();
      await previousApproval.onClick();
      assert.equal(view().editor.value, first.text);
      assert.equal(view().confirmation.checked, false);
      assert.deepEqual(s.writes, []);
      assert.equal(requests.length, 1);
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(s.saved, prior);
      assert.deepEqual(s.calendar, posts);
      assert.deepEqual(view().browser.clipboardWrites, []);
      view().confirmation.onChange({ target: { checked: true } });
      await view().button(save).onClick();
      assert.equal(s.writes.length, 1);
      const { snapshot } = await previewOptimization({
        ...s.target,
        revision: s.saved.revision,
      });
      assert.equal(previous(snapshot, slot), first.text);
      if (tactic === "social") posts[slot].caption = first.text;
      assert.deepEqual(s.calendar, posts);
      assertPrivateOnly(s, prior.published);
    },
  );
}
check(
  "A possible care instruction in the omitted ending removes the shorter option and retains the complete AI choice",
  async (s) => {
    const { view, full } = await compareShorter(
      s,
      "search",
      " Keep away from heat.",
    );
    assert.equal(view().choice.warningInEnding, true);
    assert.equal(view().choice.combined, undefined);
    view().choice.onChoose(true);
    assert.equal(view().editor.value, full);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A required AI sentence in the omitted ending cannot be dropped",
  async (s) => {
    const { view, original } = await compareShorter(
      s,
      "scan",
      " Let dry.",
      false,
      true,
    );
    assert.equal(view().choice.combined, undefined);
    assert.ok(view().choice.lengthWarning);
    assert.equal(view().choice.checks[0].suggested, true);
    assert.equal(view().editor.value, original);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A shortened alternative cannot restore restricted checkout wording",
  async (s) => {
    const { view } = await compareShorter(s, "scan", endingAI, true);
    assert.ok(view().choice.lengthWarning);
    assert.equal(view().choice.combined, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check("An unfinished ending cannot be silently removed", async (s) => {
  const { view, original } = await compareShorter(
    s,
    "search",
    " A partial idea",
  );
  assert.ok(view().choice.lengthWarning);
  assert.equal(view().choice.combined, undefined);
  assert.equal(view().editor.value, original);
  assert.deepEqual(s.writes, []);
});
check(
  "Typing cancels the shorter alternative before the next render",
  async (s) => {
    const { view } = await compareShorter(s);
    view().choice.combined.onReviewOmission(true);
    const stale = view().choice.combined;
    view().editor.onChange({ target: { value: "I prefer this." } });
    stale.onApply();
    stale.onPosition("start");
    assert.equal(view().editor.value, "I prefer this.");
    assert.equal(view().choice, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check("A revision change blocks an old shorter choice", async (s) => {
  const { view, original } = await compareShorter(s);
  view().choice.combined.onReviewOmission(true);
  const old = view().choice.combined;
  view().context.revision++;
  old.onApply();
  assert.equal(view().editor.value, original);
  assert.equal(view().choice, undefined);
  assert.deepEqual(s.writes, []);
});
check(
  "Merchants can select the unshortened suggestion without accepting the combined preview",
  async (s) => {
    const { view, full } = await compareShorter(s);
    const choice = view().choice;
    assert.ok(choice.combined.omitted);
    choice.onChoose(true);
    choice.combined.onApply();
    assert.equal(view().editor.value, full);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);

// M27. A detected cue rules out the shorter option. The complete wording
// remains available for manual review, and the exact ending stays visible.
const flaggedEndings = [
  ["Spanish", "Advertencia: mantener fuera del alcance de los niños."],
  ["French", "Ne pas utiliser sur du bois."],
  ["German", "Vorsicht bei Hitze."],
  ["Portuguese", "Não usar perto do fogo."],
  ["Italian", "Attenzione ai bambini."],
  ["Arabic", "تَحْذِير: يُحفظ بعيدًا عن الحرارة."],
  ["Hindi", "बच्चों से दूर रखें।"],
  ["Malayalam", "മുന്നറിയിപ്പ്: തീയിൽ നിന്ന് അകറ്റി വയ്ക്കുക."],
  ["Tamil", "எச்சரிக்கை: குழந்தைகளிடம் கொடுக்க வேண்டாம்."],
  ["Chinese", "请勿靠近火源。"],
  ["Japanese", "注意してください。"],
  ["English with a nonbreaking hyphen", "Hand‑wash separately."],
  ["Full-width English", "ＷＡＲＮＩＮＧ: Fragile."],
];
for (const [language, warning] of flaggedEndings) {
  check(
    language + " warning in the ending keeps the entire AI suggestion intact",
    async (s) => {
      const ending = " " + warning;
      const { view, requests, full, original } = await compareShorter(
        s,
        "scan",
        ending,
      );
      const choice = view().choice;
      assert.equal(choice.warningInEnding, true);
      assert.equal(choice.flaggedEnding, ending);
      assert.equal(choice.combined, undefined);
      assert.equal(choice.suggestion, full);
      assert.equal(view().editor.value, original);
      choice.onChoose(true);
      assert.equal(view().editor.value, full);
      assert.equal(view().confirmation, undefined);
      assert.deepEqual(s.writes, []);
      assert.equal(requests.length, 1);
    },
  );
}
check(
  "Changing placement revokes an earlier omission review and blocks stale apply handlers",
  async (s) => {
    const { view, original } = await compareShorter(s);
    view().choice.combined.onReviewOmission(true);
    const old = view().choice.combined;
    old.onPosition("start");
    old.onApply();
    assert.equal(view().choice.combined.position, "start");
    assert.equal(view().choice.combined.omissionReviewed, false);
    view().choice.combined.onApply();
    assert.equal(view().editor.value, original);
    view().choice.combined.onReviewOmission(true);
    const current = view().choice.combined;
    current.onApply();
    assert.equal(view().editor.value, current.text);
    assert.equal(view().confirmation.checked, false);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Clearing the omission checkbox immediately cancels the old enabled action",
  async (s) => {
    const { view, original } = await compareShorter(s);
    view().choice.combined.onReviewOmission(true);
    const old = view().choice.combined;
    old.onReviewOmission(false);
    old.onApply();
    old.onReviewOmission(true);
    assert.equal(view().choice.combined.omissionReviewed, false);
    assert.equal(view().editor.value, original);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Rejecting a reviewed suggestion does not transfer acknowledgement to a new comparison",
  async (s) => {
    const { view, requests, original } = await compareShorter(s);
    view().choice.combined.onReviewOmission(true);
    const old = view().choice;
    old.onChoose(false);
    await view().button("Suggest with AI").onClick();
    assert.equal(view().choice.combined.omissionReviewed, false);
    old.combined.onApply();
    assert.equal(view().editor.value, original);
    assert.equal(view().choice.combined.omissionReviewed, false);
    assert.equal(requests.length, 2);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A reviewed shorter caption cannot migrate to another post",
  async (s) => {
    const { view } = await compareShorter(s, "social");
    view().choice.combined.onReviewOmission(true);
    const old = view().choice.combined;
    view().post.onChange({ target: { value: "1" } });
    view().button("Discard and switch post").onClick();
    const caption = view().editor.value;
    old.onApply();
    assert.equal(view().editor.value, caption);
    assert.equal(view().choice, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Unrecognized multilingual conditions still need a human review before shortening",
  async (s) => {
    const ending = " Conserver dans son emballage.";
    const { view, original } = await compareShorter(s, "scan", ending);
    const old = view().choice.combined;
    assert.equal(old.omitted, ending);
    old.onApply();
    assert.equal(view().editor.value, original);
    assert.equal(view().confirmation, undefined);
    old.onReviewOmission(true);
    assert.equal(view().editor.value, original);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);

// M28. Reopen an accepted shorter version without another generation.
const reviewFull = "Review full suggestion";
async function acceptedShorter(s, tactic = "scan", ending = endingAI) {
  const setup = await compareShorter(s, tactic, ending);
  const { view } = setup;
  view().choice.combined.onReviewOmission(true);
  const accepted = view().choice.combined.text;
  view().choice.combined.onApply();
  assert.equal(view().editor.value, accepted);
  return { ...setup, accepted };
}
for (const tactic of generatedTactics) {
  check(
    tactic +
      " reopens a shortened AI edit, preserves undo on dismissal and restores the full text without another AI request",
    async (s) => {
      const { view, requests, slot, original, accepted, full, detail } =
        await acceptedShorter(s, tactic);
      const save = tactic === "social" ? "Save caption" : "Save to draft";
      const prior = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const reads = s.stockReads.length;
      assert.equal(view().button(reviewFull).type, "button");
      view().confirmation.onChange({ target: { checked: true } });
      const oldApproval = view().button(save);
      view().button(reviewFull).onClick();
      await oldApproval.onClick();
      assert.deepEqual(s.writes, []);
      const comparison = view().choice;
      assert.equal(comparison.current, accepted);
      assert.equal(comparison.suggestion, full);
      assert.equal(comparison.previousOmission, endingAI);
      assert.equal(comparison.combined, undefined);
      assert.deepEqual(comparison.checks, [detailCheck(detail, true, false)]);
      assert.equal(view().editor.value, accepted);
      assert.equal(view().confirmation, undefined);
      assert.equal(view().button(save), undefined);
      comparison.onChoose(false);
      assert.equal(view().editor.value, accepted);
      assert.equal(view().confirmation.checked, false);
      await oldApproval.onClick();
      assert.deepEqual(s.writes, []);
      view().button("Undo AI suggestion").onClick();
      assert.equal(view().editor.value, original);
      assert.equal(view().button(reviewFull), undefined);
      view().button("Redo AI suggestion").onClick();
      assert.equal(view().editor.value, accepted);
      view().button(reviewFull).onClick();
      comparison.onChoose(true);
      assert.equal(view().editor.value, accepted);
      assert.equal(view().choice.previousOmission, endingAI);
      view().choice.onChoose(true);
      assert.equal(view().editor.value, full);
      assert.equal(view().button(reviewFull), undefined);
      assert.deepEqual(view().missing, [detail]);
      assert.equal(view().confirmation, undefined);
      view().button("Undo AI suggestion").onClick();
      assert.equal(view().editor.value, accepted);
      assert.equal(view().confirmation.checked, false);
      assert.deepEqual(s.writes, []);
      assert.equal(requests.length, 1);
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(s.saved, prior);
      assert.deepEqual(s.calendar, posts);
      assert.deepEqual(view().browser.clipboardWrites, []);
      view().confirmation.onChange({ target: { checked: true } });
      await view().button(save).onClick();
      assert.equal(s.writes.length, 1);
      const { snapshot } = await previewOptimization({
        ...s.target,
        revision: s.saved.revision,
      });
      assert.equal(previous(snapshot, slot), accepted);
      if (tactic === "social") posts[slot].caption = accepted;
      assert.deepEqual(s.calendar, posts);
      assertPrivateOnly(s, prior.published);
    },
  );
}
check(
  "An ordinary complete combined suggestion needs no full-text recovery control",
  async (s) => {
    const { view } = await compareWithOmission(s);
    view().choice.combined.onApply();
    assert.equal(view().button(reviewFull), undefined);
    assert.ok(view().button("Undo AI suggestion"));
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A manual edit invalidates a captured review action before React commits the replacement",
  async (s) => {
    const { view } = await acceptedShorter(s);
    const previous = view().button(reviewFull);
    view().editor.onChange({ target: { value: "My latest text." } });
    previous.onClick();
    assert.equal(view().editor.value, "My latest text.");
    assert.equal(view().choice, undefined);
    assert.equal(view().button(reviewFull), undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A new requirement selection is checked again when the full suggestion is reopened",
  async (s) => {
    const { view } = await acceptedShorter(s);
    const old = view().button(reviewFull);
    requireRow(view, 1, false);
    old.onClick();
    assert.equal(view().choice, undefined);
    view().button(reviewFull).onClick();
    assert.equal(view().choice.checks, undefined);
    view().choice.onChoose(true);
    assert.equal(view().confirmation.checked, false);
    assert.deepEqual(s.writes, []);
  },
);
check("A stale merchant cannot open the original AI text", async (s) => {
  const { view, accepted } = await acceptedShorter(s);
  const action = view().button(reviewFull);
  view().context.scope = "another:merchant";
  action.onClick();
  assert.equal(view().choice, undefined);
  assert.equal(view().button(reviewFull), undefined);
  assert.equal(view().editor.value, accepted);
  assert.deepEqual(s.writes, []);
});
check(
  "Post switching discards the full AI comparison and stale actions cannot edit the next caption",
  async (s) => {
    const { view } = await acceptedShorter(s, "social");
    view().button(reviewFull).onClick();
    const old = view().choice;
    view().post.onChange({ target: { value: "1" } });
    view().button("Discard and switch post").onClick();
    const current = view().editor.value;
    old.onChoose(true);
    assert.equal(view().editor.value, current);
    assert.equal(view().choice, undefined);
    assert.equal(view().button(reviewFull), undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A private save clears the locally retained suggestion and prevents replaying review",
  async (s) => {
    const { view } = await acceptedShorter(s);
    const review = view().button(reviewFull);
    view().confirmation.onChange({ target: { checked: true } });
    await view().button("Save to draft").onClick();
    review.onClick();
    assert.equal(view().choice, undefined);
    assert.equal(view().button(reviewFull), undefined);
    assert.equal(s.writes.length, 1);
  },
);
check(
  "The retained Arabic ending is exact, including its original joining spaces",
  async (s) => {
    const ending = "  هذا لون أزرق.";
    const { view, full } = await acceptedShorter(s, "scan", ending);
    view().button(reviewFull).onClick();
    assert.equal(view().choice.previousOmission, ending);
    assert.equal(view().choice.suggestion, full);
    assert.deepEqual(s.writes, []);
  },
);

// M29. An accidental whole-field deletion can be reversed before typing.
const undoClear = "Undo clear";
function clearEditor(view) {
  view().editor.onChange({ target: { value: "" } });
}
for (const tactic of generatedTactics) {
  check(
    tactic +
      " recovers an exact cleared edit and rejects the old save even after new approval",
    async (s) => {
      const { view, requests, slot } = await withRequiredDetail(s, tactic);
      const original = "A soft brush. " + requiredDetail;
      const before = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const reads = s.stockReads.length;
      const save = tactic === "social" ? "Save caption" : "Save to draft";
      view().editor.onChange({ target: { value: original } });
      requireRow(view, 1);
      view().confirmation.onChange({ target: { checked: true } });
      const stale = view().button(save);
      clearEditor(view);
      await stale.onClick();
      assert.deepEqual(s.writes, []);
      assert.equal(view().editor.value, "");
      assert.equal(view().confirmation, undefined);
      assert.equal(view().button(save), undefined);
      assert.deepEqual(view().missing, [requiredDetail]);
      assert.equal(view().button(undoClear).type, "button");
      assert.equal(view().button("Undo AI suggestion"), undefined);
      view().button(undoClear).onClick();
      assert.equal(view().button(undoClear), undefined);
      assert.equal(view().editor.value, original);
      assert.deepEqual(view().missing, []);
      assert.equal(view().confirmation.checked, false);
      assert.equal(view().button(save).disabled, true);
      await stale.onClick();
      view().confirmation.onChange({ target: { checked: true } });
      await stale.onClick();
      assert.deepEqual(s.writes, []);
      assert.deepEqual(s.saved, before);
      assert.deepEqual(s.calendar, posts);
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(requests, []);
      assert.deepEqual(view().browser.clipboardWrites, []);
      await view().button(save).onClick();
      assert.equal(s.writes.length, 1);
      const { snapshot } = await previewOptimization({
        ...s.target,
        revision: s.saved.revision,
      });
      assert.equal(previous(snapshot, slot), original);
      if (tactic === "social") posts[slot].caption = original;
      assert.deepEqual(s.calendar, posts);
      assertPrivateOnly(s, before.published);
    },
  );
}
check(
  "Undo clear returns the previous shortened suggestion, full comparison and AI undo without regeneration",
  async (s) => {
    const { view, accepted, original, full, requests } =
      await acceptedShorter(s);
    clearEditor(view);
    assert.equal(view().button(reviewFull), undefined);
    view().button(undoClear).onClick();
    assert.equal(view().editor.value, accepted);
    assert.equal(view().confirmation.checked, false);
    view().button(reviewFull).onClick();
    assert.equal(view().choice.suggestion, full);
    view().choice.onChoose(false);
    view().button("Undo AI suggestion").onClick();
    assert.equal(view().editor.value, original);
    assert.equal(requests.length, 1);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A previous restoration can still be undone after recovering the cleared field",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    const result = restoreDetail(view, copy, true);
    clearEditor(view);
    view().button(undoClear).onClick();
    assert.equal(view().editor.value, result);
    view().button(undoRestoration).onClick();
    assert.equal(view().editor.value, copy);
    assert.equal(view().restorePreview, result);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Starting another edit invalidates clear recovery before the next render and the next deletion remembers only that edit",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    view().editor.onChange({ target: { value: "First." } });
    clearEditor(view);
    const old = view().button(undoClear);
    view().editor.onChange({ target: { value: "Second." } });
    old.onClick();
    assert.equal(view().editor.value, "Second.");
    assert.equal(view().button(undoClear), undefined);
    clearEditor(view);
    old.onClick();
    assert.equal(view().editor.value, "");
    view().button(undoClear).onClick();
    assert.equal(view().editor.value, "Second.");
    assert.equal(view().button(undoClear), undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Partial deletions and whitespace-only content never trigger a misleading recovery option",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    for (const value of ["Addition.", "Add.", "  ", ""]) {
      view().editor.onChange({ target: { value } });
      assert.equal(view().button(undoClear), undefined);
    }
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Restoring raw multilingual input preserves spaces, emoji and line breaks without enabling an invalid save",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    const raw = "  مرحبا 🧽\n  നന്ദി  ";
    view().editor.onChange({ target: { value: raw } });
    clearEditor(view);
    view().button(undoClear).onClick();
    assert.equal(view().editor.value, raw);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "The full local text limit can be recovered and remains too long for approval",
  async (s) => {
    const { view } = await withRequiredDetail(s, "search");
    const raw = "A".repeat(4000);
    view().editor.onChange({ target: { value: raw } });
    clearEditor(view);
    view().button(undoClear).onClick();
    assert.equal(view().editor.value, raw);
    assert.equal(view().confirmation, undefined);
    assert.equal(view().editor["aria-invalid"], true);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A recovered restricted phrase still cannot be saved or approved",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    view().editor.onChange({ target: { value: "Checkout now." } });
    clearEditor(view);
    view().button(undoClear).onClick();
    assert.equal(view().editor.value, "Checkout now.");
    assert.equal(view().confirmation, undefined);
    assert.equal(view().button("Save to draft"), undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A merchant scope change hides the cleared wording and makes its old button inert",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    clearEditor(view);
    const old = view().button(undoClear);
    view().context.scope = "merchant:other";
    old.onClick();
    assert.equal(view().button(undoClear), undefined);
    assert.equal(view().editor.value, "");
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Cleared captions stay in their own review and cannot replace another post",
  async (s) => {
    const { view } = await withRequiredDetail(s, "social");
    clearEditor(view);
    view().post.onChange({ target: { value: "1" } });
    view().button("Stay in review").onClick();
    const old = view().button(undoClear);
    view().post.onChange({ target: { value: "1" } });
    view().button("Discard and switch post").onClick();
    const current = view().editor.value;
    old.onClick();
    assert.equal(view().editor.value, current);
    assert.equal(view().button(undoClear), undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Changing requirements while the editor is empty does not revive an obsolete restoration",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    const result = restoreDetail(view, copy, true);
    clearEditor(view);
    requireRow(view, 1, false);
    view().button(undoClear).onClick();
    assert.equal(view().editor.value, result);
    assert.equal(view().button(undoRestoration), undefined);
    assert.equal(view().confirmation.checked, false);
    assert.deepEqual(s.writes, []);
  },
);

// M30. Browser input events identify a paste without exposing clipboard data.
const undoPaste = "Undo paste";
function inputPaste(view, value, inputType = "insertFromPaste") {
  view().editor.onChange({
    target: { value },
    nativeEvent: {
      inputType,
      get clipboardData() {
        throw new Error("No clipboard access allowed");
      },
      get dataTransfer() {
        throw new Error("No transfer access allowed");
      },
    },
  });
}
for (const tactic of generatedTactics) {
  check(
    tactic +
      " restores the exact edit before a paste, rechecks required wording and needs a new approval",
    async (s) => {
      const { view, requests, slot } = await withRequiredDetail(s, tactic);
      const original = "A new brush. " + requiredDetail;
      const prior = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const reads = s.stockReads.length;
      const save = tactic === "social" ? "Save caption" : "Save to draft";
      view().editor.onChange({ target: { value: original } });
      requireRow(view, 1);
      view().confirmation.onChange({ target: { checked: true } });
      const old = view().button(save);
      inputPaste(view, "A new brush. Round handle.");
      await old.onClick();
      assert.equal(view().button(undoPaste).type, "button");
      assert.equal(view().editor.value, "A new brush. Round handle.");
      assert.deepEqual(view().missing, [requiredDetail]);
      assert.equal(view().confirmation, undefined);
      assert.equal(view().button(save), undefined);
      assert.equal(view().button("Undo AI suggestion"), undefined);
      view().button(undoPaste).onClick();
      assert.equal(view().editor.value, original);
      assert.deepEqual(view().missing, []);
      assert.equal(view().confirmation.checked, false);
      assert.equal(view().button(undoPaste), undefined);
      assert.equal(view().button("Redo AI suggestion"), undefined);
      assert.equal(view().button(save).disabled, true);
      view().confirmation.onChange({ target: { checked: true } });
      await old.onClick();
      assert.deepEqual(s.writes, []);
      assert.deepEqual(s.saved, prior);
      assert.deepEqual(s.calendar, posts);
      assert.equal(s.stockReads.length, reads);
      assert.deepEqual(requests, []);
      assert.equal(view().browser.clipboardReads, 0);
      assert.deepEqual(view().browser.clipboardWrites, []);
      await view().button(save).onClick();
      const { snapshot } = await previewOptimization({
        ...s.target,
        revision: s.saved.revision,
      });
      assert.equal(previous(snapshot, slot), original);
      if (tactic === "social") posts[slot].caption = original;
      assert.deepEqual(s.calendar, posts);
      assert.equal(s.writes.length, 1);
      assertPrivateOnly(s, prior.published);
    },
  );
}
check(
  "Repeated pastes keep just the most recent recovery and stale controls cannot replace new text",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    inputPaste(view, "One.");
    const old = view().button(undoPaste);
    inputPaste(view, "Two.");
    old.onClick();
    assert.equal(view().editor.value, "Two.");
    view().button(undoPaste).onClick();
    assert.equal(view().editor.value, "One.");
    assert.equal(view().button(undoPaste), undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Typing invalidates paste recovery immediately and never infers a paste from a large input",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    inputPaste(view, "New text.");
    const old = view().button(undoPaste);
    view().editor.onChange({ target: { value: "a".repeat(800) } });
    old.onClick();
    assert.equal(view().editor.value, "a".repeat(800));
    for (const type of [
      "insertText",
      "insertCompositionText",
      "insertFromDrop",
      "historyUndo",
      "deleteContentBackward",
    ]) {
      inputPaste(view, "New " + type + ".", type);
      assert.equal(view().button(undoPaste), undefined);
    }
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Undo paste restores a shortened edit and its exact previous AI comparison without a generation",
  async (s) => {
    const { view, accepted, requests, full } = await acceptedShorter(s);
    inputPaste(view, "Mistake.");
    assert.equal(view().button(reviewFull), undefined);
    view().button(undoPaste).onClick();
    assert.equal(view().editor.value, accepted);
    view().button(reviewFull).onClick();
    assert.equal(view().choice.suggestion, full);
    assert.equal(requests.length, 1);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A multiline paste still offers formatting, and accepting it replaces the paste recovery",
  async (s) => {
    const { view } = await withRequiredDetail(s, "search");
    inputPaste(view, pasted);
    assert.ok(view().button(undoPaste));
    assert.equal(view().singleLinePreview, "Kitchen brush for daily use.");
    view().button("Use one line").onClick();
    assert.equal(view().button(undoPaste), undefined);
    assert.equal(view().editor.value, "Kitchen brush for daily use.");
    view().button("Undo formatting").onClick();
    assert.equal(view().editor.value, pasted);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Over-limit pastes remain recoverable after cancelling sentence selection",
  async (s) => {
    const { view } = await withRequiredDetail(s, "search");
    const original = view().editor.value;
    const { value } = sentenceFixture("search");
    inputPaste(view, value);
    assert.ok(view().button("Use shorter wording"));
    assert.ok(view().button(undoPaste));
    view().button("Choose sentences").onClick();
    assert.equal(view().button(undoPaste), undefined);
    view().button("Cancel sentence selection").onClick();
    view().button(undoPaste).onClick();
    assert.equal(view().editor.value, original);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "A rejected oversized paste leaves the earlier value and its recovery intact",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    const original = view().editor.value;
    inputPaste(view, "Permitted.");
    inputPaste(view, "A".repeat(4001));
    assert.equal(view().editor.value, "Permitted.");
    view().button(undoPaste).onClick();
    assert.equal(view().editor.value, original);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Whitespace-only changes undo exactly with multilingual text, emoji and newlines",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    const raw = "  مرحبا 🧽\n  നന്ദി  ";
    view().editor.onChange({ target: { value: raw } });
    inputPaste(view, raw.trim());
    view().button(undoPaste).onClick();
    assert.equal(view().editor.value, raw);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Pasting into an empty field undoes to an empty field without resurrecting older cleared text",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    clearEditor(view);
    inputPaste(view, "Fresh copy.");
    view().button(undoPaste).onClick();
    assert.equal(view().editor.value, "");
    assert.equal(view().button(undoClear), undefined);
    assert.equal(view().button(undoPaste), undefined);
    assert.equal(view().confirmation, undefined);
    assert.deepEqual(s.writes, []);
  },
);
check(
  "Restricted pasted wording cannot be approved and undo restores the private edit",
  async (s) => {
    const { view } = await withRequiredDetail(s);
    const original = view().editor.value;
    inputPaste(view, "Checkout now.");
    assert.equal(view().button("Save to draft"), undefined);
    assert.equal(view().confirmation, undefined);
    view().button(undoPaste).onClick();
    assert.equal(view().editor.value, original);
    assert.deepEqual(s.writes, []);
  },
);
check("An old paste action cannot affect another merchant", async (s) => {
  const { view } = await withRequiredDetail(s);
  inputPaste(view, "New description.");
  const old = view().button(undoPaste);
  view().context.scope = "merchant:other";
  old.onClick();
  assert.equal(view().button(undoPaste), undefined);
  assert.equal(view().editor.value, "New description.");
  assert.deepEqual(s.writes, []);
});
check(
  "Switching posts discards paste recovery and protects the new caption",
  async (s) => {
    const { view } = await withRequiredDetail(s, "social");
    inputPaste(view, "New caption.");
    const old = view().button(undoPaste);
    view().post.onChange({ target: { value: "1" } });
    view().button("Discard and switch post").onClick();
    const current = view().editor.value;
    old.onClick();
    assert.equal(view().editor.value, current);
    assert.equal(view().button(undoPaste), undefined);
    assert.deepEqual(s.writes, []);
  },
);

// M31. Real React client, synthetic document, synthetic services.
const { reactClient } = await import("./react-client.mjs");
const mountReview = reactClient(
  root,
  {
    previewOptimization,
    approveOptimization,
    generateOptimization,
    rollbackOptimization,
  },
  await import(source("lib/optimization-edit.ts")),
  await import(source("lib/promotion-calendar.ts")),
);
check(
  "React client opens the real review portal and handles a paste",
  async (s) => {
    installGenerators(s, "scan");
    await mountReview(s.target, async (ui) => {
      await ui.click("Preview change");
      const dialog = ui.nodes("dialog")[0];
      assert.ok(dialog.open);
      assert.equal(dialog.parentNode, ui.document.body);
      await ui.input("My earlier edit.");
      await ui.input("Unexpected paste.", "insertFromPaste");
      assert.equal(ui.editor().value, "Unexpected paste.");
      await ui.click("Undo paste");
      assert.equal(ui.editor().value, "My earlier edit.");
      assert.deepEqual(s.writes, []);
    });
  },
);
function clientConsent(ui) {
  return ui
    .nodes("input")
    .find(
      (n) =>
        n.type === "checkbox" &&
        n.getAttribute("data-required") === null &&
        n.getAttribute("data-sentence") === null,
    );
}
for (const tactic of generatedTactics) {
  check(
    "React client " +
      tactic +
      " connects delegated edits, paste recovery and separate approval to one private write",
    async (s) => {
      installGenerators(s, tactic);
      const prior = structuredClone(s.saved);
      const posts = structuredClone(s.calendar);
      const save = tactic === "social" ? "Save caption" : "Save to draft";
      await mountReview(s.target, async (ui) => {
        await ui.click("Preview change");
        const next = "Draft text for a new brush.";
        await ui.input(next);
        assert.equal(ui.button(save).disabled, true);
        await ui.click(clientConsent(ui));
        assert.equal(ui.button(save).disabled, false);
        await ui.input("Accidental replacement.", "insertFromPaste");
        assert.equal(clientConsent(ui).checked, false);
        await ui.click("Undo paste");
        assert.equal(ui.editor().value, next);
        assert.equal(ui.button(save).disabled, true);
        assert.deepEqual(s.writes, []);
        await ui.click(clientConsent(ui));
        await ui.click(save);
        assert.equal(s.writes.length, 1);
        assert.equal(ui.editor(), undefined);
        assert.equal(
          ui.window.dispatch("beforeunload").defaultPrevented,
          false,
        );
        const { snapshot } = await previewOptimization({
          ...s.target,
          revision: s.saved.revision,
        });
        const slot =
          tactic === "social"
            ? snapshot.posts.findIndex((p) => p.channel !== "homepage")
            : 0;
        assert.equal(previous(snapshot, slot), next);
        if (tactic === "social") posts[slot].caption = next;
        assert.deepEqual(s.calendar, posts);
        assertPrivateOnly(s, prior.published);
        await ui.click("Done");
        assert.equal(ui.nodes("dialog").length, 0);
      });
    },
  );
}
check(
  "React client shows a real AI wording comparison, omission review, shorter acceptance and full-text recovery",
  async (s) => {
    const { responses, requests } = installGenerators(s, "scan");
    const lead = "Our brush. Practical use.";
    const ending = " Rounded edges.";
    const detail = "Only for " + "x".repeat(800 - lead.length - 11) + ".";
    s.saved.draft.studio.copy[second.id] = "Care. " + detail;
    responses.description.description = lead + ending;
    await mountReview(s.target, async (ui) => {
      await ui.click("Preview change");
      const original = "Merchant copy.";
      await ui.input(original);
      await ui.click(
        ui.nodes("input").find((n) => n.getAttribute("data-required") === "1"),
      );
      await ui.click("Suggest with AI");
      const accept = "Use shorter suggestion with required wording";
      assert.equal(ui.button(accept).disabled, true);
      assert.equal(
        ui.nodes("del").find((n) => n.textContent === ending).textContent,
        ending,
      );
      await ui.click(clientConsent(ui));
      assert.equal(ui.button(accept).disabled, false);
      await ui.click("At start");
      assert.equal(ui.button(accept).disabled, true);
      await ui.click(clientConsent(ui));
      await ui.click(accept);
      assert.equal(ui.editor().value, detail + " " + lead);
      assert.equal(clientConsent(ui).checked, false);
      await ui.click("Review full suggestion");
      assert.ok(ui.nodes("mark").some((n) => n.textContent === ending));
      await ui.click("Keep shorter wording");
      await ui.click("Undo AI suggestion");
      assert.equal(ui.editor().value, original);
      assert.equal(ui.button("Save to draft"), undefined);
      assert.equal(requests.length, 1);
      assert.deepEqual(s.writes, []);
    });
  },
);
check(
  "React client Strict Mode retains one leave warning and removes it on unmount",
  async (s) => {
    await mountReview(s.target, async (ui) => {
      await ui.click("Preview change");
      assert.equal(ui.window.dispatch("beforeunload").defaultPrevented, false);
      await ui.input("A local edit.");
      await ui.input("A second edit.");
      assert.equal(ui.window.listeners.get("beforeunload").length, 1);
      assert.equal(ui.window.dispatch("beforeunload").defaultPrevented, true);
      await ui.click("Cancel");
      await ui.click("Stay in review");
      assert.equal(ui.editor().value, "A second edit.");
      assert.equal(ui.document.activeElement, ui.editor());
      await ui.dispose();
      assert.equal(ui.window.listeners.get("beforeunload").length, 0);
      assert.equal(ui.nodes("dialog").length, 0);
      assert.deepEqual(s.writes, []);
    });
  },
);
check(
  "React client changing account discards the original portal and never presents previous text",
  async (s) => {
    await mountReview(s.target, async (ui) => {
      await ui.click("Preview change");
      await ui.input("Private text only.");
      const previousDialog = ui.nodes("dialog")[0];
      ui.ctx.scope = "other:merchant";
      await ui.render();
      assert.equal(previousDialog.open, false);
      assert.equal(ui.editor(), undefined);
      assert.ok(!ui.document.body.textContent.includes("Private text only."));
      assert.equal(ui.window.dispatch("beforeunload").defaultPrevented, false);
      assert.deepEqual(s.writes, []);
    });
  },
);
check(
  "React client rejects private save if the reviewed product leaves My Products",
  async (s) => {
    await mountReview(s.target, async (ui) => {
      await ui.click("Preview change");
      await ui.input("New wording.");
      await ui.click(clientConsent(ui));
      s.saved.my_products = [first];
      await ui.click("Save to draft");
      assert.equal(ui.editor().value, "New wording.");
      assert.deepEqual(s.writes, []);
      assert.equal(ui.nodes("dialog").length, 1);
    });
  },
);
check(
  "React client duplicate save events in one update produce one private write",
  async (s) => {
    await mountReview(s.target, async (ui) => {
      await ui.click("Preview change");
      await ui.input("Privately revised wording.");
      await ui.click(clientConsent(ui));
      const save = ui.button("Save to draft");
      await ui.act(async () => {
        save.dispatch("click", { button: 0 });
        save.dispatch("click", { button: 0 });
      });
      assert.equal(s.writes.length, 1);
      assert.equal(s.saved.revision, 10);
      assert.equal(
        s.saved.draft.studio.copy[second.id],
        "Privately revised wording.",
      );
      assert.equal(ui.editor(), undefined);
    });
  },
);
check(
  "React client reconciles a lost save response without duplicating the private write",
  async (s) => {
    await mountReview(s.target, async (ui) => {
      await ui.click("Preview change");
      await ui.input("Privately revised wording.");
      await ui.click(clientConsent(ui));
      s.lostResponse = true;
      await ui.click("Save to draft");
      assert.equal(s.writes.length, 1);
      await ui.click("Check saved version");
      assert.match(ui.document.body.textContent, /Private draft V10 matches/);
      assert.equal(s.writes.length, 1);
      assert.equal(ui.window.dispatch("beforeunload").defaultPrevented, false);
    });
  },
);

// M33: some input methods send a value without reporting an inputType.
// Offer neutral, one-step undo without guessing what was on the clipboard.
for (const tactic of generatedTactics) {
  check("Unclassified input is reversible without reapproving " + tactic, async (s) => {
    installGenerators(s, tactic);
    const save = tactic === "social" ? "Save caption" : "Save to draft";
    await mountReview(s.target, async (ui) => {
      await ui.click("Preview change");
      const original = "Brush with a blue handle.";
      await ui.input(original);
      await ui.click(clientConsent(ui));
      assert.equal(ui.button(save).disabled, false);
      await ui.input("Replacement wording.", "");
      assert.equal(ui.button("Undo paste"), undefined);
      assert.equal(clientConsent(ui).checked, false);
      await ui.click("Undo edit");
      assert.equal(ui.editor().value, original);
      assert.equal(ui.button(save).disabled, true);
      assert.equal(ui.button("Undo edit"), undefined);
      assert.deepEqual(s.writes, []);
    });
  });
}
check("Unclassified edits keep only one step and reject stale controls", async (s) => {
  const { view } = await withRequiredDetail(s);
  const editor = view().editor;
  editor.onChange({ target: { value: "Local replacement." }, nativeEvent: { type: "input" } });
  const old = view().button("Undo edit");
  assert.ok(old);
  inputPaste(view, "Latest wording.", "");
  old.onClick();
  assert.equal(view().editor.value, "Latest wording.");
  view().button("Undo edit").onClick();
  assert.equal(view().editor.value, "Local replacement.");
  assert.equal(view().button("Undo edit"), undefined);
  assert.deepEqual(s.writes, []);
});
check("An unclassified edit cannot cross merchant scope", async (s) => {
  const { view } = await withRequiredDetail(s);
  inputPaste(view, "Current account only.", "");
  const old = view().button("Undo edit");
  view().context.scope = "merchant:other";
  old.onClick();
  assert.equal(view().button("Undo edit"), undefined);
  assert.equal(view().editor.value, "Current account only.");
  assert.deepEqual(s.writes, []);
});
check("Composition, typing, drop and browser undo are not unclassified edits", async (s) => {
  const { view } = await withRequiredDetail(s);
  for (const type of ["insertText", "insertCompositionText", "insertFromDrop", "historyUndo"]) {
    inputPaste(view, type, type);
    assert.equal(view().button("Undo edit"), undefined);
    assert.equal(view().button("Undo paste"), undefined);
  }
  view().editor.onChange({
    target: { value: "Composition" },
    nativeEvent: { type: "input", isComposing: true },
  });
  assert.equal(view().button("Undo edit"), undefined);
  inputPaste(view, "Quotation.", "insertFromPasteAsQuotation");
  view().button("Undo paste").onClick();
  assert.equal(view().editor.value, "Composition");
  assert.deepEqual(s.writes, []);
});
