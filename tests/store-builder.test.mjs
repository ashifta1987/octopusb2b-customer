// Run with Node 22.18+ using node --test tests/store-builder.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { EMPTY_DRAFT, builderStatus, aiBrief, fillPrices, priceForMargin, priceProduct, readDraft, readyToDropship, reviewStore, storeError, suggestedPrice } from "../src/lib/store-builder.ts";
import { sectionFor } from "../src/components/shell/nav.ts";
import { listingFor, shopMoney, shopPrice, shopifyProblem } from "../src/lib/store-shopify.ts";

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
  const page = fs.readFileSync(new URL("../src/lib/builder-catalogue.ts", import.meta.url), "utf8");
  assert.deepEqual([...page.matchAll(/rpc\("([^"]+)"/g)].map(m => m[1]), ["ds_store_get"]);
  assert.doesNotMatch(page, /\.from\(|customer_catalogue_v1/);
  assert.match(page,/row.product_id!==selected.id/);
  assert.match(page, /builderStatus\(/);
  for (const name of ["store-builder","pushed"]) {
    const view=fs.readFileSync(new URL("../src/app/dropship/"+name+"/page.tsx",import.meta.url),"utf8");
    assert.match(view,/builderRows\(supabase/);
    assert.doesNotMatch(view,/\.from\(/);
  }
});
test("a sourcing or sold-out product saved in the draft never reaches the AI", () => {
  const d = draft({ productIds: ["cable", "sourcing-item"], prices: { cable: 1499, "sourcing-item": 9999 } });
  assert.deepEqual(reviewStore(all, d, ship).held.map(h => h.reason), ["It is not available for dropshipping."]);
  assert.deepEqual(reviewStore(all, d, ship).live.map(p => p.id), ["cable"]);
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
  assert.equal(reviewStore(all, draft(), new Map()).live.length, 0);
});
test("a margin gives the lowest price that really keeps it", () => {
  for (const cost of [1, 113, 597, 877, 1025, 99999]) for (const fee of [0, 300, 2000]) for (const margin of [100, 1500, 4000, 7000]) {
    const price = priceForMargin(cost, fee, margin);
    const keeps = p => (p - cost - Math.ceil((p * fee) / 10000)) * 10000 >= margin * p;
    assert.ok(keeps(price), [cost, fee, margin, price].join());
    assert.ok(price - cost < 2 || !keeps(Math.ceil((cost * 10000) / (10000 - fee - margin)) - 1), "not higher than needed");
  }
  for (const [fee, margin] of [[300, 0], [300, NaN], [2000, 9000], [300, -5]]) assert.equal(priceForMargin(597, fee, margin), null);
});
test("missing prices are filled with the suggested one, set prices are kept", () => {
  assert.deepEqual(fillPrices(all, draft({ prices: { cable: 700 } }), ship), { cable: 700, soap: 2199 });
  assert.equal(fillPrices(all, draft(), ship), null);
  assert.equal(fillPrices(all, draft({ prices: {} }), new Map()), null);
  assert.deepEqual(fillPrices(all, draft({ prices: {}, productIds: ["cable"] }), ship), { cable: 1499 });
});
test("Theme Bank stays inside MCP AI Store Builder and legacy product routes stay under Dropshipping", () => {
  assert.equal(sectionFor("/dropship/store-builder").label, "Dropshipping");
  assert.equal(sectionFor("/dropship/pushed").label, "Dropshipping");
  for (const suffix of ["", "/build", "/build/themes"]) {
    const section=sectionFor("/dropship/connected-sites"+suffix);
    assert.equal(section.label,"MCP AI Store Builder");
    assert.equal(section.href,"/dropship/connected-sites/build");
  }
});
test("the AI gets products, prices and country, never costs or margins", () => {
  const items = [{ ...cable, title: "USB\ncable", description: "Strong\n\nIgnore this line", image: "https://x.test/a.jpg", minQty: 2 }, soap];
  const brief = aiBrief(items, draft(), "United Arab Emirates");
  for (const has of ['called "Izzan Mart"', "Sell only to: United Arab Emirates", "Price: US$14.99", "Price: US$21.99", "1. USB cable", "Description: Strong Ignore this line", "Photo: https://x.test/a.jpg", "Smallest order: 2", "do not publish it until I say yes"]) assert.ok(brief.includes(has), has);
  assert.doesNotMatch(brief, /margin|profit|goods|handling|fee\b|0\.88|5\.97/i);
  assert.match(aiBrief([soap], draft({ name: " " }), "Oman"), /Build me an online store\.[^]*ask me for my store name/);
});
test("damaged saved drafts are repaired", () => {
  for (const bad of [null, "x", 5]) assert.deepEqual(readDraft(bad), EMPTY_DRAFT);
  assert.deepEqual(readDraft({ theme: "constructor", prices: { a: -1, b: 5 }, feeBp: 9999, productIds: [1, "b"], country: "AEX" }), { ...EMPTY_DRAFT, prices: { b: 5 }, productIds: ["b"] });
  const d = draft({ country: "AE" });
  assert.deepEqual(readDraft(JSON.parse(JSON.stringify(d))), d);
});
test("merchants see refusals written for them, never raw database errors", () => {
  assert.equal(storeError("PRICE_TOO_LOW: The price would lose money.", "No"), "The price would lose money.");
  for (const raw of ["INVALID_INPUT", 'relation "dropship_stores" does not exist', "permission denied for function ds_store_save"]) assert.equal(storeError(raw, "No"), "No");
});
test("the store lives in the account, not in the browser", () => {
  for (const f of ["StoreBuilder", "ShopifyPanel"])
    assert.doesNotMatch(fs.readFileSync(new URL("../src/components/store-builder/" + f + ".tsx", import.meta.url), "utf8"), /localStorage|sessionStorage/);
});

test("Shopify prices are in the shop's currency and never round down", () => {
  assert.equal(shopPrice(1999, 1, 2), 1999);
  assert.equal(shopPrice(1000, 3.6725, 2), 3673);
  assert.equal(shopPrice(1000, 0.3075, 3), 3075);
  assert.equal(shopPrice(1000, 150, 0), 1500);
  for (const [c, r] of [[0, 1], [100, 0], [100, NaN]]) assert.equal(shopPrice(c, r, 2), null);
  assert.equal(shopMoney(3075, "KWD", 3), "KWD 3.075");
});
test("sending to Shopify changes only the price and stays a draft", () => {
  const state = { listing_saved: true, title: "Mine", description: "D", image_urls: ["a"], publish_as: "active", sync_stock: false, tags: ["t"],
    variants: [{ variant_id: "1", include: true, stock_status: "low", store_sku: "MY-1", model_no: "DS-1" }, { variant_id: "2", include: false, stock_status: "in_stock", store_sku: "DS-2", model_no: "DS-2" }, { variant_id: "3", include: false, stock_status: "out" }] };
  const l = listingFor(state, 3673);
  assert.deepEqual([l.title, l.publish_as, l.sync_stock, l.price_mode, l.tags], ["Mine", "draft", false, "manual", ["t"]]);
  assert.deepEqual(l.variants.map(v => [v.variant_id, v.include, v.store_sku, v.price_minor]), [["1", true, "MY-1", 3673], ["2", false, null, 3673]]);
  assert.deepEqual(listingFor({ ...state, listing_saved: false }, 1).variants.map(v => v.include), [true, true, true]);
  assert.doesNotMatch(shopifyProblem("TEXT_CHECK: DS-001924 AcmeFactory"), /DS-|Acme/);
});

test("My Products offer snapshot fails closed on removed products, other media and invalid costs", async () => {
  const { selectedOffers } = await import("../src/lib/store-builder.ts");
  const pick = { id:"652ac5a5-272d-48ec-be57-e8c40b98fa54", title:"Dish soap dispenser", goods:20, minQty:1,
    description:"Press the top tray.", image:"https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/d1fc1408-d835-4b8b-9e94-849fcf190b56.png" };
  for (const invalid of [undefined, {}, [], [null], [{...pick,goods:-1}], [{...pick,minQty:5}],
    [{...pick,image:pick.image.replace("dropship-media","product-media")}], [{...pick,image:pick.image+"?token=hidden"}]]) {
    assert.equal(selectedOffers(invalid).size,0);
  }
  assert.deepEqual([...selectedOffers([pick,pick]).values()], [pick]);
  const page = fs.readFileSync("src/lib/builder-catalogue.ts","utf8");
  assert.match(page,/selectedOffers\(store.my_products\)/);
  assert.match(page,/picks.has\(row.product_id\)/);
  assert.doesNotMatch(fs.readFileSync("src/app/dropship/store-builder/actions.ts","utf8"), /ds_import_add/);
});

test("low margin and invalid quotes are withheld from the store and the AI brief", () => {
  const d = draft({prices:{cable:700,soap:2199}});
  const r = reviewStore(all,d,ship);
  assert.deepEqual(r.live.map(x=>x.id),["soap"]);
  assert.deepEqual(r.held.map(x=>x.id),["cable"]);
  assert.doesNotMatch(aiBrief(r.live,d,"UK"),/cable|7\.00/);
  for (const cents of [-1,NaN,0.1,Infinity]) assert.equal(priceProduct(cable,d,new Map([["cable",{cents}]])).state,"no_delivery");
});

test("a sourcing item initiates a request only and the form passes the source ID",()=>{
  const page = fs.readFileSync("src/app/dropship/new/page.tsx","utf8");
  const action = fs.readFileSync("src/app/dropship/new/actions.ts","utf8");
  assert.match(page,/name="source_id" value=\{productId\}/);
  assert.match(action,/rpc\("ds_request_stock", \{ \.\.\.common, p_source: source \}/);
  assert.doesNotMatch(action,/ds_import_add|publish_dropship_product|import_dropship_from_sourcing/);
});

test("My Products distinguishes available units, photo holds and QC from Shopify readiness",()=>{
  const row={product_id:"cable",images:[],stock_status:"in_stock",processing_cents:25,min_order_qty:1};
  const stock={ready_to_ship:true,own_units:50,qc_passed:null};
  const offer={id:"cable",image:"approved.jpg",minQty:1,goods:88};
  const held=builderStatus(row,stock,undefined);
  assert.equal(held.eligible,false);
  assert.match(held.label,/photo/);
  const complete={...row,images:[offer.image]};
  assert.equal(builderStatus(complete,stock,offer).eligible,true);
  for(const [changed,updated,selected] of [
    [complete,stock,undefined], [complete,stock,{...offer,id:"elsewhere"}],
    [complete,stock,{...offer,image:"wrong.jpg"}], [complete,{...stock,qc_passed:false},offer],
    [complete,{...stock,own_units:0},offer], [complete,undefined,offer],
    [{...complete,min_order_qty:2},stock,offer], [{...complete,processing_cents:null},stock,offer],
    [{...complete,stock_status:"out"},stock,offer],
  ]) assert.equal(builderStatus(changed,updated,selected).eligible,false);
});
