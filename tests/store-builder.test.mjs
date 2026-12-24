// Run with Node 22.18+ using node --test tests/store-builder.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { EMPTY_DRAFT, priceProduct, publishStore, readDraft, readStore, readyToDropship, reviewStore, sameStore, storeBuilderEnabled, storeError, suggestedPrice } from "../src/lib/store-builder.ts";

const product = (id, goodsCents) => ({ id, title: "Item " + id, description: "", category: "", image: null, minQty: 1, goodsCents, handlingCents: 25 });
const cable = product("cable", 88), soap = product("soap", 20);
const all = [cable, soap];
const ship = new Map([["cable", { cents: 484, daysMin: 5, daysMax: 25 }], ["soap", { cents: 832, daysMin: null, daysMax: null }]]);
const draft = p => ({ ...EMPTY_DRAFT, name: "Izzan Mart", productIds: ["cable", "soap"], prices: { cable: 1499, soap: 2199 }, ...p });

test("only products that can be dropshipped now are offered", () => {
  const stock = { ready_to_ship: true, qc_passed: null };
  assert.equal(readyToDropship({ stock_status: "in_stock" }, stock), true);
  assert.equal(readyToDropship({ stock_status: "in_stock", only_for_you: true }, undefined), true);
  for (const [status, s] of [["out", stock], ["out_of_stock", stock], [null, stock], ["made_to_order", stock], ["in_stock", undefined],
    ["in_stock", { ready_to_ship: false, qc_passed: true }], ["in_stock", { ready_to_ship: true, qc_passed: false }]])
    assert.equal(readyToDropship({ stock_status: status }, s), false, status + JSON.stringify(s));
});
test("the page reads the dropshipping catalogue and no other", () => {
  const page = fs.readFileSync(new URL("../src/app/dropship/store-builder/page.tsx", import.meta.url), "utf8");
  assert.deepEqual([...page.matchAll(/rpc\("([^"]+)"/g)].map(m => m[1]), ["ds_store_get", "customer_catalogue_v1"]);
  assert.doesNotMatch(page, /\.from\(/);
  assert.match(page, /readyToDropship\(/);
});
test("a sourcing or sold-out product saved in the draft is never published", () => {
  const d = draft({ productIds: ["cable", "sourcing-item"], prices: { cable: 1499, "sourcing-item": 9999 } });
  assert.deepEqual(reviewStore(all, d, ship).held.map(h => h.reason), ["It is not available for dropshipping."]);
  assert.deepEqual(publishStore(all, d, ship, "AE", false).store.products.map(p => p.id), ["cable"]);
});
test("price covers goods, handling, delivery and the payment fee", () => {
  const r = priceProduct(cable, draft(), ship);
  assert.deepEqual([r.cost, r.suggested, r.fee, r.profit, r.state], [597, 1499, 45, 857, "ok"]);
  assert.deepEqual([suggestedPrice(877), suggestedPrice(396), suggestedPrice(400)], [2199, 999, 1099]);
  const at = price => priceProduct(cable, draft({ prices: { cable: price } }), ship).state;
  assert.deepEqual([at(500), at(597), at(700), at(900)], ["loss", "loss", "low", "ok"]);
});
test("unknown delivery, missing prices and losses stay hidden", () => {
  const only = new Map([["cable", ship.get("cable")]]);
  assert.deepEqual(reviewStore(all, draft(), only).held.map(h => h.reason), ["The delivery cost to this country is not known."]);
  assert.equal(reviewStore(all, draft({ prices: { cable: 1499 } }), ship).held[0].reason, "No selling price yet.");
  assert.equal(publishStore(all, draft(), new Map(), "AE", true).ok, false);
});
test("low margins need a yes, and bad store details block publishing", () => {
  const low = draft({ prices: { cable: 700, soap: 2199 } });
  assert.equal(publishStore(all, low, ship, "AE", false).ok, false);
  assert.equal(publishStore(all, low, ship, "AE", true).ok, true);
  for (const bad of [{ name: " !! " }, { email: "nope" }, { headline: "From octopus" }]) assert.equal(publishStore(all, draft(bad), ship, "AE", true).ok, false);
});
test("shoppers never receive costs, margins or stock", () => {
  const s = publishStore(all, draft(), ship, "AE", false);
  assert.deepEqual(Object.keys(s.store.products[0]).sort(), ["category", "description", "id", "image", "minQty", "priceCents", "title"]);
  assert.doesNotMatch(JSON.stringify(s.store), /goods|handling|margin|profit|fee|stock/i);
});
test("damaged saved drafts are repaired and production is closed", () => {
  for (const bad of [null, "x", 5]) assert.deepEqual(readDraft(bad), EMPTY_DRAFT);
  assert.deepEqual(readDraft({ theme: "constructor", prices: { a: -1, b: 5 }, feeBp: 9999, productIds: [1, "b"], country: "AEX" }), { ...EMPTY_DRAFT, prices: { b: 5 }, productIds: ["b"] });
  const d = draft({ country: "AE" });
  assert.deepEqual(readDraft(JSON.parse(JSON.stringify(d))), d);
  assert.equal(readStore({ name: "x", theme: "nope", products: [] }), null);
  process.env.VERCEL_ENV = "production"; assert.equal(storeBuilderEnabled(), false);
  delete process.env.VERCEL_ENV; assert.equal(storeBuilderEnabled(), true);
});
test("unpublished changes are found whatever order the database returns keys in", () => {
  const { store } = publishStore(all, draft(), ship, "AE", false);
  const flip = o => Object.fromEntries(Object.entries(o).reverse());
  assert.equal(sameStore(store, { ...flip(store), products: store.products.map(flip) }), true);
  assert.equal(sameStore(store, { ...store, products: store.products.map(p => ({ ...p, priceCents: p.priceCents + 1 })) }), false);
  assert.equal(sameStore(store, { ...store, name: "Other" }), false);
});
test("merchants see refusals written for them, never raw database errors", () => {
  assert.equal(storeError("PRICE_TOO_LOW: The price would lose money.", "No"), "The price would lose money.");
  for (const raw of ["INVALID_INPUT", 'relation "dropship_stores" does not exist', "permission denied for function ds_store_save"]) assert.equal(storeError(raw, "No"), "No");
});
test("the store lives in the account, not in the browser", () => {
  for (const f of ["StoreBuilder", "StorePreview", "StoreView"])
    assert.doesNotMatch(fs.readFileSync(new URL("../src/components/store-builder/" + f + ".tsx", import.meta.url), "utf8"), /localStorage|sessionStorage/);
});
