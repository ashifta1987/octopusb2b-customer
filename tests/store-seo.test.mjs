import test from "node:test";
import assert from "node:assert/strict";
import { stripTypeScriptTypes } from "node:module";
import { readFileSync } from "node:fs";
import {
  freshContent,
  readStudio,
  readContent,
} from "../src/lib/studio-content.ts";
import { readHostedStore, isHostedStorePath } from "../src/lib/hosted-store.ts";
import { compareStore } from "../src/lib/store-review.ts";
import { defaults, themes } from "../src/lib/store-design.ts";
import { changes } from "../src/lib/store-versions.ts";
import { photoAllowed } from "../src/lib/store-marketing.ts";
process.env.VERCEL_ENV = "production";
const {
  snippet,
  ideasForSearch,
  searchUrls,
  xmlForStore,
  storeRoot,
  cleanSnippet,
  readSuggestion,
} = await import("../src/lib/store-seo.ts");
const id = "aaaaaaaa-1000-4000-8000-000000000001",
  other = "aaaaaaaa-1000-4000-8000-000000000002",
  handle = "bbbbbbbb-1000-4000-8000-000000000003";
const pair = {
  title: "Sink essentials",
  description: "Explore the dish soap dispenser.",
};
const seo = { ...pair, keywords: ["dish soap", "dispenser", "kitchen"] };
const draft = {
  ...freshContent(),
  productSeo: { [id]: { ...pair, cost: "hidden" }, [other]: pair },
};
const product = {
  index: 1,
  title: "Dish soap dispenser",
  description: "A kitchen item",
  category: "Kitchen",
  image:
    "https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/test.png",
  available: true,
  priceCents: 2599,
  seo: pair,
};
const home = {
  name: "Zayad",
  headline: "For your home",
  email: "hello@example.test",
  country: "GB",
  theme: "sea",
  design: defaults(themes[0]),
  returns: "Contact support",
  products: [product],
  checkoutEnabled: false,
  studio: {
    ...draft,
    searchable: true,
    pages: [
      { slug: "faq", label: "FAQs", enabled: true, body: "Some details" },
      { slug: "about", label: "About", enabled: false, body: "Hidden" },
    ],
  },
};
const shop = readHostedStore(home);
test("SEO stays with selected product IDs, drops stale entries, private fields and invalid copy", () => {
  assert.deepEqual(readStudio(draft, [id]).productSeo, { [id]: pair });
  assert.equal(readStudio(draft, []).productSeo, undefined);
  for (const bad of [
    { title: "<meta>" },
    { description: "x".repeat(161) },
    { title: "x".repeat(66) },
  ])
    assert.equal(
      readStudio({ ...draft, productSeo: { [id]: { ...pair, ...bad } } }, [id]),
      undefined,
    );
  assert.equal(readContent(draft).productSeo, undefined);
  assert.deepEqual(shop.products[0].seo, pair);
  assert.ok(!JSON.stringify(shop).includes(id));
  assert.equal(shop.checkoutEnabled, false);
});
test("version history and publication review include product search overrides, not identifiers", () => {
  assert.ok(
    changes({ studio: draft }, { studio: freshContent() }).includes(
      "Product SEO",
    ),
  );
  const old = { ...shop, products: [{ ...product, seo: undefined }] };
  const diff = compareStore(old, shop).filter((d) => d.changed);
  assert.equal(diff.length, 2);
  assert.ok(diff.every((d) => d.label.includes("Search")));
  assert.ok(!JSON.stringify(diff).includes(id));
});
test("keywords and snippets use listing facts, keep default copy separate and reject unsafe model text", () => {
  assert.deepEqual(snippet("Zayad", "Home", undefined, product), pair);
  assert.equal(
    snippet("Zayad", "Home", undefined, {
      ...product,
      seo: { ...pair, title: "" },
    }).title,
    "Dish soap dispenser · Zayad",
  );
  assert.ok(
    ideasForSearch(product, "Zayad").keywords.includes("dish soap dispenser"),
  );
  assert.equal(cleanSnippet("X   😃x", 3), "X 😃");
  assert.deepEqual(readSuggestion(seo), seo);
  for (const patch of [
    { title: "<script>" },
    { description: "Buy now" },
    { keywords: ["a", "b", "A"] },
    { keywords: ["test", "<>", "c"] },
  ])
    assert.equal(readSuggestion({ ...seo, ...patch }), undefined);
});
test("anonymous sitemap is store scoped, excludes disabled pages and empty, private or unavailable selections", () => {
  const root = "https://app.octopusb2b.com/s/" + handle;
  assert.equal(storeRoot(handle), root);
  assert.deepEqual(searchUrls(handle, shop), [
    root,
    root + "/p/1",
    root + "/pages/faq",
  ]);
  const xml = xmlForStore(handle, shop);
  assert.equal(xml.match(/<loc>/g).length, 3);
  assert.doesNotMatch(
    xml,
    /Hidden|about|price|checkout|aaaaaaa|email|cost|dropship-media/,
  );
  for (const state of [
    { studio: undefined },
    { studio: { ...draft, searchable: false } },
    { products: [] },
    { products: [{ ...product, available: false }] },
    { products: [{ ...product, image: null }] },
  ])
    assert.doesNotMatch(xmlForStore(handle, { ...shop, ...state }), /<loc>/);
  assert.throws(() => storeRoot("invalid"));
  assert.equal(isHostedStorePath("/s/" + handle + "/sitemap.xml"), true);
  for (const path of [
    "/sitemap.xml",
    "/s/" + handle + "/sitemap-xml",
    "/s/" + handle + "/sitemap.xml/admin",
    "/s/" + id + "/api",
  ])
    assert.ok(!isHostedStorePath(path));
});
function moduleFor(path, deps, names, cut = "") {
  let src = readFileSync(path, "utf8");
  if (cut) src = src.slice(src.indexOf(cut));
  src = src.replace(/^import [\s\S]*?;$/gm, "").replace(/^export /gm, "");
  return Function(
    ...Object.keys(deps),
    stripTypeScriptTypes(src) + "\nreturn {" + names + "}",
  )(...Object.values(deps));
}
test("canonical, open graph and robots use the published store only and fail closed", async () => {
  let state = shop;
  const { storefrontMeta } = moduleFor(
    "src/lib/hosted-store-server.ts",
    {
      readPublicStore: async () => state,
      searchUrls,
      snippet,
      storeRoot,
      cleanSnippet,
    },
    "storefrontMeta",
    "export async function storefrontMeta",
  );
  const result = await storefrontMeta(handle, "1");
  assert.deepEqual(result.robots, { index: true, follow: true });
  assert.equal(result.title.absolute, pair.title);
  assert.equal(result.openGraph.description, pair.description);
  assert.equal(result.alternates.canonical, storeRoot(handle) + "/p/1");
  assert.equal((await storefrontMeta(handle, "2")).robots.index, false);
  assert.equal(
    (await storefrontMeta(handle, undefined, "about")).robots.index,
    false,
  );
  assert.equal(
    (await storefrontMeta(handle, undefined, "faq")).robots.index,
    true,
  );
  state = { ...shop, studio: draft };
  assert.equal((await storefrontMeta(handle)).robots.index, false);
  assert.equal((await storefrontMeta(handle, "1")).alternates, undefined);
  state = null;
  assert.equal((await storefrontMeta(handle)).robots.index, false);
});
test("sitemap route is uncached, unavailable handles return 404, disabled stores disclose no URLs", async () => {
  let current = null;
  const { GET } = moduleFor(
    "src/app/s/[handle]/sitemap.xml/route.ts",
    { readPublicStore: async () => current, xmlForStore },
    "GET",
  );
  const call = () => GET(null, { params: Promise.resolve({ handle }) });
  assert.equal((await call()).status, 404);
  current = { ...shop, studio: draft };
  const response = await call();
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.doesNotMatch(await response.text(), /<loc>/);
  current = shop;
  assert.match(await (await call()).text(), /\/pages\/faq/);
});
test("AI requires a fresh listing before and after generation and never accepts sourcing media", async () => {
  let calls = 0,
    selected = false,
    change = false;
  const { seoIdeas } = moduleFor(
    "src/app/dropship/store-builder/seo-actions.ts",
    {
      readSuggestion,
      photoAllowed,
      preparePromotion: async () =>
        selected ? { checkedAt: "now" } : { error: "gone" },
      requestSearchText: async () => {
        calls++;
        if (change) selected = false;
        return { seo };
      },
    },
    "seoIdeas",
  );
  assert.ok((await seoIdeas({}, id, product)).error);
  selected = true;
  assert.ok(
    (
      await seoIdeas({}, id, {
        ...product,
        image: product.image.replace("dropship-media", "sourcing"),
      })
    ).error,
  );
  assert.equal(calls, 0);
  assert.deepEqual((await seoIdeas({}, id, product)).suggestion, seo);
  change = true;
  assert.ok((await seoIdeas({}, id, product)).error);
  assert.equal(calls, 2);
});
