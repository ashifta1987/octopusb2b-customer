import { browse, initialFilters } from "../src/lib/store-discovery.ts";
import { starterPages } from "../src/lib/store-pages.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  readPages,
  readUsage,
  pageSuggestions,
  usePageText,
  editablePages,
  movePage,
  isSlug,
  pageLink,
  faqEntry,
} from "../src/lib/store-pages.ts";
import { readHostedStore, isHostedStorePath } from "../src/lib/hosted-store.ts";
import { freshContent, readStudio } from "../src/lib/studio-content.ts";
import { compareStore } from "../src/lib/store-review.ts";
import { themes, defaults } from "../src/lib/store-design.ts";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const handle = "aaaaaaaa-1000-4000-8000-000000000001";
const pages = editablePages().map((p) => ({
  ...p,
  enabled: true,
  body:
    p.slug === "faq"
      ? "Can I ask? Email us.\nHow to browse? Use Home."
      : "Our " + p.slug + " text",
}));
const fixture = {
  name: "Store",
  theme: "sea",
  country: "GB",
  email: "help@example.test",
  returns: "Contact us.",
  products: [
    {
      index: 1,
      title: "Dish soap dispenser",
      priceCents: 2599,
      available: true,
    },
  ],
  studio: { ...freshContent(), pages },
  checkoutEnabled: false,
};
test("menu order persists without mutating the undo snapshot", () => {
  const moved = movePage(pages, 3, -1);
  assert.equal(moved[2].slug, "contact");
  assert.equal(pages[3].slug, "contact");
  assert.deepEqual(
    readStudio({ ...fixture.studio, pages: moved }, []).pages,
    moved,
  );
  assert.equal(movePage(pages, 0, -1), pages);
  assert.deepEqual(
    editablePages([pages[3]]).map((p) => p.slug),
    ["contact", "about", "faq", "shipping"],
  );
});
test("only four known, internal routes qualify for anonymous page reads", () => {
  for (const p of pages) assert.ok(isHostedStorePath(pageLink(handle, p.slug)));
  for (const slug of [
    "checkout",
    "../contact",
    "faq/extra",
    "__proto__",
    "returns",
    "https://example.org",
  ]) {
    assert.equal(isSlug(slug), false);
    assert.equal(isHostedStorePath("/s/" + handle + "/pages/" + slug), false);
  }
});
test("hidden pages stay in draft only, unsafe or ambiguous data rejected", () => {
  const page = { ...pages[0], enabled: false, body: "PRIVATE" };
  const studio = { ...fixture.studio, pages: [page, ...pages.slice(1)] };
  assert.equal(readStudio(studio, []).pages.length, 4);
  const published = readHostedStore({ ...fixture, studio });
  assert.equal(published.studio.pages.length, 3);
  assert.ok(!JSON.stringify(published).includes("PRIVATE"));
  for (const bad of [
    [page, page],
    [{ ...page, slug: "buy" }],
    [{ ...page, label: "" }],
    [{ ...page, body: "<script>" }],
    [{ ...page, body: "x".repeat(2201) }],
    [{ ...page, enabled: true, body: "  " }],
  ]) {
    assert.equal(readPages(bad), undefined);
  }
  assert.deepEqual(readPages([{ ...page, price: 1, secret: "x" }]), [page]);
});
test("review shows text and order changes separately", () => {
  const next = movePage(pages, 0, 1);
  next[0] = { ...next[0], body: "New content" };
  const result = compareStore(
    readHostedStore(fixture),
    readHostedStore({ ...fixture, studio: { ...fixture.studio, pages: next } }),
  );
  assert.deepEqual(
    result.filter((r) => r.changed).map((r) => r.label),
    ["Page menu", "Page content · faq"],
  );
  assert.deepEqual(faqEntry("How? Ask."), { question: "How?", answer: "Ask." });
  assert.equal(faqEntry("Plain paragraph"), null);
});

// Render the actual storefront component without the Next build or a database.
registerHooks({
  resolve(name, ctx, next) {
    if (name === "@/components/store-builder/Shopping")
      return next(new URL("../src/components/store-builder/Shopping.tsx", import.meta.url).href, ctx);
    if (name.startsWith("@/lib/"))
      return next(
        new URL("../src/lib/" + name.slice(6) + ".ts", import.meta.url).href,
        ctx,
      );
    if (name.endsWith(".module.css"))
      return {
        url: "data:text/javascript,export default {}",
        shortCircuit: true,
      };
    return next(name, ctx);
  },
  load(url, ctx, next) {
    if (!url.endsWith("StoreCanvas.tsx") && !url.endsWith("Shopping.tsx")) return next(url, ctx);
    const source = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      fileName: new URL(url).pathname,
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText;
    return { format: "module", source, shortCircuit: true };
  },
});
const { StoreCanvas } =
  await import("../src/components/store-builder/StoreCanvas.tsx");
test("all 50 storefront themes render real navigation, FAQ, delivery destination and contact links", () => {
  for (const theme of themes) {
    const store = readHostedStore({ ...fixture, design: defaults(theme) });
    for (const page of [undefined, ...pages.map((p) => p.slug)]) {
      const html = renderToStaticMarkup(
        createElement(StoreCanvas, { store, handle, page }),
      );
      for (const p of pages) assert.ok(html.includes(pageLink(handle, p.slug)));
      if (page === "faq")
        assert.ok(html.includes("<summary>Can I ask?</summary>"));
      if (page === "contact")
        assert.ok(html.includes("mailto:help@example.test"));
      if (page === "shipping")
        assert.ok(html.includes("Delivery destination · United Kingdom"));
      assert.ok(!html.includes("/checkout"));
      assert.ok(!html.includes("<form"));
    }
  }
});
test("classic content, hidden pages and private previews do not create new public page links", () => {
  const design = defaults(themes[0]);
  const html = (store, h) =>
    renderToStaticMarkup(createElement(StoreCanvas, { store, handle: h }));
  for (const output of [
    html({ ...fixture, design, studio: undefined }, handle),
    html(
      {
        ...fixture,
        design,
        studio: {
          ...fixture.studio,
          pages: pages.map((p) => ({ ...p, enabled: false })),
        },
      },
      handle,
    ),
    html({ ...fixture, design }, undefined),
  ])
    assert.equal(output.includes("/pages/"), false);
});

test("starter copy validates without model output, products, destinations or credentials", () => {
  const pages = starterPages();
  assert.equal(pages.length, 4);
  assert.deepEqual(readPages(pages), pages);
  assert.ok(
    pages
      .find((p) => p.slug === "faq")
      .body.split("\n")
      .every((line) => faqEntry(line)),
  );
  assert.doesNotMatch(JSON.stringify(pages), /@|https?:|DS-|United Kingdom/);
});

test("one suggestion leaves the other three pages, labels, and menu order unchanged", () => {
  const existing = movePage(pages, 3, -1);
  const selected = existing.find((p) => p.slug === "contact");
  const suggestions = pageSuggestions(
    { contact: "Email our store." },
    "contact",
  );
  const next = usePageText(existing, suggestions);
  assert.deepEqual(
    existing.map((p) => p.slug),
    next.map((p) => p.slug),
  );
  assert.notEqual(selected.body, "Email our store.");
  assert.equal(next.find((p) => p.slug === "contact").body, "Email our store.");
  for (let i = 0; i < existing.length; i++)
    if (existing[i] !== selected) assert.equal(existing[i], next[i]);
  assert.equal(
    pageSuggestions({ about: "New", contact: "Text" }, "about"),
    undefined,
  );
  assert.equal(pageSuggestions({ about: "New" }), undefined);
  assert.equal(pageSuggestions({ checkout: "Buy" }, "checkout"), undefined);
  assert.equal(pageSuggestions({ faq: "<script>" }, "faq"), undefined);
  assert.equal(
    pageSuggestions(
      Object.fromEntries(starterPages().map((p) => [p.slug, p.body])),
    ).length,
    4,
  );
});
test("quota projection keeps account details private and rejects malformed data", () => {
  const usage = {
    remaining: 0,
    limit: 10,
    resetsAt: Date.now() + 3600000,
    retryAt: Date.now() + 3600000,
    sharedBusy: false,
  };
  assert.deepEqual(readUsage({ ...usage, bucket: "internal" }), usage);
  assert.equal(readUsage({ ...usage, remaining: -1 }), null);
  assert.equal(readUsage({ ...usage, retryAt: null }), null);
  assert.equal(readUsage({ ...usage, retryAt: Infinity }), null);
  assert.equal(readUsage({ ...usage, remaining: 11 }), null);
  assert.equal(
    readUsage({ ...usage, remaining: 4, sharedBusy: true }).remaining,
    4,
  );
});

test("shopper search uses only the supplied catalogue and preserves original product links", () => {
  const rows = [
    {
      index: 1,
      title: "Dish soap dispenser",
      priceCents: 2599,
      category: "Kitchen",
      description: "Sponge tray",
      collections: ["Essentials"],
      available: true,
    },
    {
      index: 2,
      title: "Café cup",
      priceCents: 1299,
      category: "Kitchen",
      description: "Glazed",
      collections: ["Coffee"],
      available: true,
    },
    {
      index: 3,
      title: "Basket",
      priceCents: 1299,
      category: "Home",
      description: "Woven",
      collections: ["Essentials"],
      available: true,
    },
    {
      index: 4,
      title: "Hidden",
      priceCents: 199,
      category: "Kitchen",
      description: "Dish",
      available: false,
    },
  ];
  const indices = (patch, show = true) =>
    browse(rows, { ...initialFilters, ...patch }, show).map((p) => p.index);
  assert.deepEqual(indices({ query: "  tray  DISH " }), [1]);
  assert.deepEqual(indices({ query: "cafe" }), [2]);
  assert.deepEqual(indices({ query: "Kitchen" }, false), []);
  assert.deepEqual(
    indices({ category: "Kitchen", collection: "Essentials" }),
    [1],
  );
  assert.deepEqual(indices({ sort: "price-up" }), [2, 3, 1]);
  assert.deepEqual(indices({ sort: "price-down" }), [1, 2, 3]);
  assert.deepEqual(indices({ sort: "title" }), [3, 2, 1]);
  assert.deepEqual(indices({ query: "no such product" }), []);
  assert.deepEqual(indices({ query: "Hidden" }), []);
  assert.deepEqual(indices({}), [1, 2, 3]);
  assert.deepEqual(browse([], initialFilters), []);
  assert.deepEqual(
    rows.map((p) => p.index),
    [1, 2, 3, 4],
  );
});
test("all theme home pages offer search and photo enlargement stays inside the store", () => {
  for (const t of themes) {
    const store = readHostedStore({
      ...fixture,
      design: defaults(t),
      products: [
        {
          ...fixture.products[0],
          image:
            "https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/soap.png",
        },
      ],
    });
    const main = renderToStaticMarkup(
      createElement(StoreCanvas, { store, handle }),
    );
    const detail = renderToStaticMarkup(
      createElement(StoreCanvas, { store, handle, detail: 1 }),
    );
    assert.match(main, /Search<\/button>/);
    assert.ok(main.includes("/s/" + handle + "/p/1"));
    assert.match(detail, /Enlarge product photo/);
    assert.match(detail, /Zoom in/);
    assert.doesNotMatch(detail, /href="[^"]*checkout/);
  }
});

import { projectPromo, readPromo } from "../src/lib/studio-content.ts";
const feature = {
  product: handle,
  style: "spotlight",
  label: "In focus",
  heading: "A closer look",
};
test("promotions follow only the selected product and never retain stale public positions", () => {
  const input = {
    ...freshContent(),
    promo: { ...feature, slot: 1, price: 0, checkoutEnabled: true },
  };
  assert.deepEqual(readStudio(input, [handle]).promo, feature);
  assert.equal(readStudio(input, []).promo, undefined);
  assert.equal(
    readStudio(
      { ...input, promo: { ...feature, product: undefined, slot: 1 } },
      [handle],
    ).promo,
    undefined,
  );
  const output = projectPromo(feature, [{ id: "other" }, { id: handle }]);
  assert.deepEqual(output, {
    style: "spotlight",
    label: "In focus",
    heading: "A closer look",
    slot: 2,
  });
  assert.equal(projectPromo(feature, [{ id: "other" }]), undefined);
  for (const patch of [
    { style: "ad" },
    { label: "<a>" },
    { heading: "" },
    { heading: "x".repeat(81) },
    { slot: 0 },
    { slot: 21 },
    { slot: 1.2 },
  ])
    assert.equal(readPromo({ ...output, ...patch }), undefined);
});
test("all 150 promotion and theme combinations use the real listing, price and product route", () => {
  const product = {
    ...fixture.products[0],
    image:
      "https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/soap.png",
  };
  const render = (theme, style, overrides = {}) => {
    const store = readHostedStore({
      ...fixture,
      design: defaults(theme),
      studio: {
        ...fixture.studio,
        promo: {
          ...feature,
          slot: 1,
          style,
          href: "https://other.invalid",
          price: 0,
        },
      },
      products: [{ ...product, ...overrides }],
    });
    assert.ok(!JSON.stringify(store.studio).includes(handle));
    assert.equal(store.checkoutEnabled, false);
    return renderToStaticMarkup(createElement(StoreCanvas, { store, handle }));
  };
  for (const t of themes)
    for (const style of ["spotlight", "editorial", "ribbon"]) {
      const out = render(t, style);
      const banner = out.match(
        /<section aria-label="Featured product".*?<\/section>/,
      )?.[0];
      assert.ok(banner);
      for (const text of [
        "A closer look",
        product.title,
        product.image,
        "$25.99",
        "/p/1",
        style,
      ])
        assert.ok(banner.includes(text));
      // The shopping preview can add an item locally but cannot submit a transaction.
      assert.doesNotMatch(banner, /other.invalid|checkout|Buy now|<form|type="submit"|formaction=/i);
      assert.match(banner, /<button type="button" data-shopping="" aria-label="Add to Cart — [^"]+" disabled=""/);
    }
  for (const extra of [{ available: false }, { image: null }])
    assert.doesNotMatch(render(themes[0], "ribbon", extra), /Featured product/);
});

test("MCP contact page and footer distinguish withheld details from missing setup", () => {
  const store = readHostedStore({ ...fixture, design: defaults(themes[0]) });
  for (const page of [undefined, "contact"]) {
    const html = renderToStaticMarkup(
      createElement(StoreCanvas, { store, page, privateContacts: true }),
    );
    assert.match(html, /Contact details are hidden in this private preview/);
    assert.match(html, /Returns information is hidden in this private preview/);
    assert.doesNotMatch(html, /help@example|Contact us\.|before publishing|mailto:/);
    const published = renderToStaticMarkup(
      createElement(StoreCanvas, { store, page, handle }),
    );
    assert.match(published, /mailto:help@example.test/);
    assert.match(published, /Contact us\./);
    assert.doesNotMatch(published, /private preview/);
  }
});
