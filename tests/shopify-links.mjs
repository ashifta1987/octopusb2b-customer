import test from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {adminLink,storeDestination,destinations} from "../src/lib/shopify-links.ts";

const shop = "sample.myshopify.com";
const store = {platform:"shopify",status:"active",shop};
test("Shopify tasks resolve only to customer routes",()=>{
  assert.equal(storeDestination([store],shop,"orders"),"/dropship?view=activity#orders");
  assert.equal(storeDestination([store],shop,"products"),"/dropship-catalogue?channel=shopify");
  for(const [key,path] of destinations){
    assert.equal(storeDestination([store],shop,key),path);
    assert.ok(existsSync("src/app"+path.split(/[?#]/)[0]+"/page.tsx"),key);
  }
  assert.equal(storeDestination([store],shop,"https://example.org"),null);
  assert.equal(storeDestination([store],shop,"constructor"),null);
  assert.equal(adminLink(store),"https://admin.shopify.com/store/sample/apps/octopus-dropship-2");
});
test("reject mismatches and avoid implicit store selection",()=>{
  for (const bad of [{...store,status:"disconnected"},{...store,platform:"other"},{...store,shop:shop+".example.org"}]){
    assert.equal(adminLink(bad),null);
    assert.equal(storeDestination([bad],shop,"orders"),null);
  }
  assert.equal(storeDestination([store],"other.myshopify.com","orders"),null);
  assert.equal(storeDestination([store,{...store,shop:"other.myshopify.com"}],shop,"linked"),"/integrations?shopify=multiple");
});

import { readFileSync } from "node:fs";
test("Shopify setup explains install availability without a dead install link and includes local media", () => {
  const page = readFileSync(new URL("../src/app/integrations/page.tsx", import.meta.url), "utf8");
  assert.match(page, /New installations are currently unavailable/);
  assert.doesNotMatch(page, /apps\.shopify\.com/);
  assert.match(page, /<ShopifyAdminLink/);
  assert.match(page, /Get setup help/);
  assert.doesNotMatch(page, /woocommerce|ds_channel_waitlist|ebay/i);
  const player = readFileSync(new URL("../src/app/integrations/SetupGuide.tsx", import.meta.url), "utf8");
  assert.match(page, /<SetupGuide/);
  assert.match(player, /Play Shopify setup guide/);
  for (const file of ["shopify-guide.mp4","shopify-guide.webp"]) {
    assert.ok(player.includes('/'+file));
    assert.ok(readFileSync(new URL("../public/"+file,import.meta.url)).length > 10000);
  }
});
