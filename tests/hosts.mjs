import assert from "node:assert/strict";
import { appOrigin, appUrl, appHost } from "../src/lib/hosts.ts";
import { portalHref } from "../src/lib/mother-links.ts";

assert.equal(appOrigin("hq", "production"), "https://hq.octopusb2b.com");
assert.equal(appOrigin("hq", "preview"), "https://octopus-b2b-git-phase1-closure-verification-sanford1.vercel.app");
assert.equal(appOrigin("hq", undefined), "https://octopus-b2b-git-phase1-closure-verification-sanford1.vercel.app");
assert.equal(appOrigin("shopify", "production"), "https://shopify.octopusb2b.com");
assert.equal(appOrigin("shopify", "preview"), "https://shopify-preview.invalid");
assert.equal(appHost("hq", "production"), "hq.octopusb2b.com");
assert.equal(appUrl("hq", "/api/v1/shipping-trial", "production"), "https://hq.octopusb2b.com/api/v1/shipping-trial");
assert.equal(appUrl("hq", "api/v1/x", "production"), "https://hq.octopusb2b.com/api/v1/x");

assert.equal(portalHref("/account/dropship/pushed"), "/dropship/pushed");
assert.equal(portalHref("/account/dropship/pushed?f=failed"), "/dropship/pushed?tab=issues");
assert.equal(portalHref("/account/orders"), "/orders");
assert.equal(portalHref("/account/support/0f3a-1"), "/support/0f3a-1");
assert.equal(portalHref("/account/kyc"), "/verification");
assert.equal(portalHref("/account/dropship/join"), "/account/invitations");
assert.equal(portalHref("/account/nothing-known"), "/dashboard");
assert.equal(portalHref("/login"), "/sign-in");
assert.equal(portalHref("/shop/products"), "/dashboard");
assert.equal(portalHref("/orders/ABC"), "/orders/ABC");
assert.equal(portalHref("//evil.example"), null);
assert.equal(portalHref("https://evil.example"), null);
assert.equal(portalHref(null), null);
console.log("hosts + mother-links checks passed");

assert.equal(portalHref("/account/dropship/catalogue?list=1"), "/dropship/pushed?tab=import");
assert.equal(portalHref("/account/dropship/stores/finish?shop=test.myshopify.com&receipt=a%2Bb&extra=1"), "/integrations/shopify/start?shop=test.myshopify.com&receipt=a%2Bb");
assert.equal(portalHref("/account/dropship/stores/finish?shop=invalid&receipt=a"), "/integrations");
assert.equal(portalHref("/account/constructor"), "/dashboard");
assert.equal(portalHref("/\\invalid.test"), null);
assert.notEqual(appOrigin("customer","preview"),"https://app.hostoctopus.com");
