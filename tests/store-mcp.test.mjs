import test from "node:test";
import assert from "node:assert/strict";
import {
  reply,
  validOAuth,
  client,
  callback,
  resource,
  sku,
  scope,
  preview,
} from "../src/lib/store-mcp.ts";
const product = {
  sku,
  title: "Press type dishwashing",
  category: "Kitchen utensils",
  description: "Press sponge",
  image: "https://example.org/item.png",
  market: "GB",
  currency: "USD",
  sellable: 5,
  checked_at:"2026-12-27T19:06:54.427715+00:00",
  retail_cents: 2599,
};
const view = { merchant: "TEST", product };
const rpc = (method, params, v = view) =>
  reply({ jsonrpc: "2.0", id: 1, method, params }, v);
const call = (name, args = {}, v) =>
  rpc("tools/call", { name, arguments: args }, v);
test("Discovery exposes only read tools", () => {
  assert.equal(
    rpc("initialize", { protocolVersion: "2025-06-18" }).result.protocolVersion,
    "2025-06-18",
  );
  const tools = rpc("tools/list").result.tools;
  assert.deepEqual(
    tools.map((t) => t.name),
    ["whoami", "search_products", "get_product", "preview_store"],
  );
  assert(
    tools.every(
      (t) => t.annotations.readOnlyHint && !t.annotations.destructiveHint,
    ),
  );
  assert.equal(call("whoami").result.structuredContent.merchant, "TEST");
  assert.equal(
    reply({ jsonrpc: "2.0", method: "notifications/initialized" }, view),
    null,
  );
});
test("Dispenser flows from search to private preview with the merchant price", () => {
  assert.deepEqual(
    call("search_products", { query: "dish soap dispenser" }).result
      .structuredContent.results,
    [product],
  );
  assert.deepEqual(
    call("get_product", { sku }).result.structuredContent.product,
    product,
  );
  const page = call("preview_store", { sku }).result.structuredContent;
  assert.equal(page.preview_url, preview);
  assert.equal(page.checkout, false);
  assert.equal(page.published, false);
  assert.equal(page.product.retail_cents, 2599);
});
test("Cannot switch merchant, see unselected items, or publish", () => {
  assert(call("get_product", { sku, org: "X" }).error);
  assert(call("publish", {}).error);
  assert(call("get_product", { sku: "any" }).result.isError);
  assert.deepEqual(
    call("search_products", { query: "cable" }).result.structuredContent
      .results,
    [],
  );
  for (const denied of [
    null,
    { ...product, sellable: 0 },
    { ...product, sku: "other" },
    { ...product, retail_cents: 0 },
  ]) {
    assert(
      call("preview_store", { sku }, { ...view, product: denied }).result
        .isError,
    );
    assert.deepEqual(
      call("search_products", {}, { ...view, product: denied }).result
        .structuredContent.results,
      [],
    );
  }
});
test("Only the pinned client, callback, scope, resource and S256", () => {
  const auth = {
    client_id: client,
    redirect_uri: callback,
    scope,
    resource,
    response_type: "code",
    state: "test",
    code_challenge: "a".repeat(43),
    code_challenge_method: "S256",
  };
  assert(validOAuth(new URLSearchParams(auth)));
  for (const k of Object.keys(auth))
    assert(!validOAuth(new URLSearchParams({ ...auth, [k]: "" })));
  const dupe = new URLSearchParams(auth);
  dupe.append("scope", scope);
  assert(!validOAuth(dupe));
  const exchange = {
    client_id: client,
    redirect_uri: callback,
    resource,
    grant_type: "authorization_code",
    code: "e".repeat(64),
    code_verifier: "z".repeat(43),
  };
  assert(validOAuth(new URLSearchParams(exchange), true));
  for (const k of Object.keys(exchange))
    assert(!validOAuth(new URLSearchParams({ ...exchange, [k]: "" }), true));
});

import {
  parseOptions,
  parseLinkOptions,
  renderProposal,
  describeProposal,
} from "../src/lib/store-mcp-proposal.ts";
import { readDraft } from "../src/lib/store-builder.ts";
import { productId } from "../src/lib/store-mcp.ts";
import { themes } from "../src/lib/store-design.ts";
import { readFileSync } from "node:fs";

test("existing ChatGPT calls get a full private Store Agent proposal with only consented fields", () => {
  const old = call(
    "preview_store",
    { sku },
    {
      ...view,
      product: {
        ...product,
        goodsCents: 1,
        privateMemo: "internal",
        org_id: "private",
      },
    },
  ).result.structuredContent;
  assert.equal(old.agent, "OctopusB2B Store Agent");
  assert.equal(old.preview_url, preview);
  assert.equal(old.saved, false);
  assert.equal(old.private, true);
  assert.equal(old.proposal.theme, "Atelier");
  assert.equal(old.proposal.pages.length, 4);
  assert.equal(old.proposal.pricing_rule, "Use saved prices");
  assert.equal(old.proposal.requires_merchant_review, true);
  assert.doesNotMatch(
    JSON.stringify(old),
    /goodsCents|privateMemo|org_id|productId|marginBp|processing_cents|access_token/,
  );
  assert.ok(
    old.alternatives.every((a) => a.preview_url.startsWith(preview + "&")),
  );
});
test("all theme IDs, promotions and starter page options round-trip to identical private proposals", () => {
  const desc = rpc("tools/list").result.tools.find(
    (x) => x.name === "preview_store",
  );
  assert.deepEqual(desc.inputSchema.required, ["sku"]);
  assert.equal(desc.inputSchema.additionalProperties, false);
  assert.equal(desc.inputSchema.properties.theme.enum.length, 50);
  for (const theme of themes)
    for (const banner of ["spotlight", "editorial", "ribbon", "none"])
      for (const pages of ["starter", "none"]) {
        const data = call("preview_store", {
          sku,
          theme: theme.id,
          banner,
          pages,
        }).result.structuredContent;
        const url = new URL(data.preview_url);
        assert.equal(
          url.origin + url.pathname,
          new URL(preview).origin + new URL(preview).pathname,
        );
        assert.equal(url.searchParams.get("mcp"), sku);
        url.searchParams.delete("mcp");
        const settings = parseOptions(Object.fromEntries(url.searchParams));
        assert.deepEqual(describeProposal(settings, sku), data.proposal);
        assert.equal(data.proposal.theme, theme.name);
        assert.equal(data.proposal.pages.length, pages === "starter" ? 4 : 0);
        assert.equal(data.proposal.banner, banner);
        assert.equal(data.checkout, false);
      }
});
test("reject unknown settings, pricing ambiguity and non-selected products across the preview boundary", () => {
  for (const candidate of [
    { theme: "other" },
    { banner: "<img>" },
    { pages: "checkout" },
    { pricing: "40%" },
    { pricing: "markup:-10" },
    { pricing: "margin:75" },
    { pricing: "markup:40.101" },
    { pricing: "margin:0" },
    { theme: ["atelier", "linen"] },
    { price: 0 },
    { save: "yes" },
    { checkout: "true" },
    { productId },
    { redirect_uri: "https://unknown.example" },
  ]) {
    assert.equal(parseOptions(candidate), undefined);
    assert.equal(
      call("preview_store", { sku, ...candidate }).error.code,
      -32602,
    );
  }
  for (const denied of [
    { image: "" },
    { market: "AE" },
    { currency: "AED" },
    { sellable: 0.5 },
    { retail_cents: "2599" },
    { sku: "other" },
  ])
    assert.ok(
      call(
        "preview_store",
        { sku },
        { ...view, product: { ...product, ...denied } },
      ).result.isError,
    );
  assert.ok(call("preview_store", { sku: "DS-000014-01" }).result.isError);
  assert.ok(call("get_product", { sku, theme: "linen" }).error);
});
test("only the authenticated builder computes price scenarios, separately from saved retail", () => {
  const draft = readDraft({
    productIds: [productId],
    prices: { [productId]: 2599 },
    name: "Kitchen",
    country: "GB",
    feeBp: 300,
    email: "private@example.com",
    returns: "Private",
  });
  const item = {
    id: productId,
    image:
      "https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/soap.png",
    title: "Dish soap dispenser",
    description: "Use the pump.",
    minQty: 1,
    goodsCents: 700,
    handlingCents: 100,
    category: "Kitchen",
  };
  const shipping = new Map([[productId, { cents: 200 }]]);
  for (const [pricing, cents] of [
    ["saved", 2599],
    ["markup:40", 1400],
    ["margin:40", 1755],
  ]) {
    const args = { theme: "linen", banner: "ribbon", pages: "none", pricing };
    const result = call("preview_store", { sku, ...args }).result
      .structuredContent;
    assert.equal(result.product.retail_cents, 2599);
    assert.equal(
      result.proposal.price_status,
      pricing === "saved"
        ? "saved retail"
        : "calculate privately in Store Builder",
    );
    const { store, line } = renderProposal(
      draft,
      [item],
      shipping,
      parseOptions(args),
    );
    assert.equal(line.price, cents);
    assert.equal(store.products[0].priceCents, cents);
    assert.equal(store.checkoutEnabled, false);
    assert.equal(store.studio.promo.slot, 1);
    assert.equal(store.design.preset, "linen");
    assert.doesNotMatch(
      JSON.stringify(store),
      /private@example|Private|goodsCents|handlingCents|652ac5a5/,
    );
  }
  assert.equal(draft.prices[productId], 2599);
  for (const items of [[], [item, item], [{ ...item, id: "other" }]])
    assert.throws(() =>
      renderProposal(draft, items, shipping, parseOptions({})),
    );
  assert.throws(() =>
    renderProposal(draft, [item], new Map(), parseOptions({})),
  );
  assert.throws(() =>
    renderProposal(
      draft,
      [item],
      shipping,
      parseOptions({ pricing: "markup:1" }),
    ),
  );
});
test("private review is separate from the autosaving builder and has no publishing, checkout or AI actions", () => {
  const component = readFileSync(
    "src/components/store-builder/McpStorePreview.tsx",
    "utf8",
  );
  assert.doesNotMatch(
    component,
    /saveDraft|publishHostedStore|StoreBuilder|onApply|fetch\(|interpretMessage|checkoutEnabled:\s*true/,
  );
  const page = readFileSync("src/app/dropship/store-builder/page.tsx", "utf8");
  assert.match(page, /consent\("review"\)/);
  assert.match(page, /new Set\(\[productId\]\)/);
  assert.ok(page.indexOf("<McpStorePreview") < page.indexOf("<StoreBuilder"));
});

test("ChatGPT referral links keep strict proposal validation", () => {
  const params = { theme: "linen", utm_source: "chatgpt.com" };
  assert.deepEqual(parseLinkOptions(params), parseOptions({ theme: "linen" }));
  assert.equal(parseOptions(params), undefined);
  assert.equal(parseLinkOptions({ ...params, publish: "1" }), undefined);
  assert.equal(parseLinkOptions({ ...params, utm_source: ["chatgpt.com"] }), undefined);
  assert.equal(parseLinkOptions({ ...params, theme: ["linen", "pearl"] }), undefined);
});

test("fresh UK catalogue consent can read multiple SKUs without changing legacy grants or previews",()=>{
  const other={...product, sku:"DS-000014-01",title:"USB cable",privateMemo:"hidden"};
  const catalogue={...view,products:[product,other,{...product,sku:"DS-000100-01",sellable:0}]};
  const read=(name,args,v=catalogue)=>call(name,args,v).result;
  assert.equal(read("search_products",{}).structuredContent.results.length,2);
  assert.equal(read("search_products",{query:"USB"}).structuredContent.results[0].sku,other.sku);
  assert.equal(read("search_products",{query:"dish soap dispenser"}).structuredContent.results.length,1);
  assert.equal(read("get_product",{sku:other.sku}).structuredContent.product.privateMemo,undefined);
  assert.ok(read("get_product",{sku:other.sku},view).isError);
  assert.ok(read("preview_store",{sku:other.sku}).isError);
  assert.ok(read("get_product",{sku:other.sku},{...catalogue,products:[]}).isError);
});
