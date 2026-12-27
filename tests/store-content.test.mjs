import test from "node:test";
import assert from "node:assert/strict";
import {
  assetUrl,
  freshContent,
  mediaName,
  move,
  readStudio,
  readContent,
} from "../src/lib/studio-content.ts";
import { readHostedStore } from "../src/lib/hosted-store.ts";
import { readDraft } from "../src/lib/store-builder.ts";
const selected = "aa000001-0000-4444-8888-000000000000",
  removed = "aa000002-0000-4444-8888-000000000000";
const studio = {
  ...freshContent(),
  story: "Kitchen essentials",
  groups: [{ title: "Kitchen", ids: [removed, selected, selected] }],
  copy: { [selected]: "A new description", [removed]: "Hidden" },
};
test("draft and restore remove copy and collection references outside current selection", () => {
  const draft = readDraft({ productIds: [selected], studio });
  assert.deepEqual(draft.studio.copy, { [selected]: "A new description" });
  assert.deepEqual(draft.studio.groups, [
    { title: "Kitchen", ids: [selected] },
  ]);
  const empty = readStudio(draft.studio, []);
  assert.deepEqual(empty.copy, {});
  assert.deepEqual(empty.groups[0].ids, []);
});
test("reject invalid artwork, duplicate sections, markup, oversized text and invalid settings", () => {
  for (const patch of [
    { banner: "https://other.example/pic.jpg" },
    { logo: "../image" },
    { order: Array(5).fill("banner") },
    { story: "<b>story</b>" },
    { seoTitle: "x".repeat(66) },
    { summary: "x".repeat(161) },
    { searchable: 1 },
    { copy: { [selected]: "y".repeat(801) } },
    { groups: Array(9).fill(studio.groups[0]) },
  ])
    assert.equal(readStudio({ ...studio, ...patch }, [selected]), undefined);
  assert.equal(freshContent().searchable, false);
});
test("drag reorders in both directions without mutating undo history", () => {
  const a = freshContent().order;
  const b = move(a, "products", "hero");
  assert.equal(b[0], "products");
  assert.deepEqual(move(b, "products", "collections"), a);
  assert.equal(a[0], "hero");
  assert.equal(move(a, "banner", "banner"), a);
});
test("artwork uses distinct store and authenticated routes, requiring exact webp filename", () => {
  assert.equal(assetUrl(selected), "/api/studio-media/" + selected + ".webp");
  assert.equal(
    assetUrl(selected, removed),
    "/s/" + removed + "/media/" + selected + ".webp",
  );
  assert.equal(assetUrl(selected, ".."), "");
  assert.equal(mediaName(selected + ".webp"), selected);
  for (const bad of [
    "../" + selected + ".webp",
    selected + ".png",
    selected + ".webp?x",
  ])
    assert.equal(mediaName(bad), null);
});
test("public projection keeps collection names but no private product IDs or copy map, rejects checkout", () => {
  const input = {
    name: "Shop",
    theme: "sea",
    country: "GB",
    email: "demo@example.com",
    returns: "Email us",
    studio,
    checkoutEnabled: false,
    products: [
      {
        index: 1,
        id: selected,
        title: "Soap dispenser",
        available: true,
        priceCents: 2599,
        goodsCents: 500,
        collections: ["Kitchen", "<tag>"],
      },
    ],
  };
  const publicStore = readHostedStore(input);
  assert.deepEqual(publicStore.studio, readContent(studio));
  assert.deepEqual(publicStore.products[0].collections, ["Kitchen"]);
  assert.equal(publicStore.products[0].priceCents, 2599);
  for (const text of [
    selected,
    removed,
    "goodsCents",
    "Hidden",
    "groups",
    "copy",
  ])
    assert.equal(JSON.stringify(publicStore).includes(text), false);
  assert.equal(readHostedStore({ ...input, checkoutEnabled: true }), null);
});
