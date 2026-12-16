import assert from "node:assert/strict";
import { appOrigin, appUrl, appHost } from "../src/lib/hosts.ts";
import { legacyRedirect, portalHref } from "../src/lib/mother-links.ts";

assert.equal(appOrigin("hq", "production"), "https://hq.octopusb2b.com");
assert.equal(appOrigin("hq", "preview"), "https://octopus-b2b-git-phase1-closure-verification-sanford1.vercel.app");
assert.equal(appOrigin("hq", undefined), "https://octopus-b2b-git-phase1-closure-verification-sanford1.vercel.app");
assert.equal(appOrigin("shopify", "production"), "https://shopify.octopusb2b.com");
assert.equal(appOrigin("shopify", "preview"), "https://shopify-preview.invalid");
assert.equal(appOrigin("customer", "production"), "https://app.octopusb2b.com");
assert.equal(appOrigin("customer", "preview"), "https://octopusb2b-customer-git-phase1-closure-verification-sanford1.vercel.app");
process.env.NEXT_PUBLIC_MOTHER_URL = "https://staging.hostoctopus.com";
assert.equal(appOrigin("hq", "production"), "https://hq.octopusb2b.com");
assert.equal(appOrigin("hq", "preview"), "https://octopus-b2b-git-phase1-closure-verification-sanford1.vercel.app");
process.env.NEXT_PUBLIC_MOTHER_URL = "https://other.example";
assert.equal(appOrigin("hq", "production"), "https://hq.octopusb2b.com");
assert.equal(appOrigin("hq", "preview"), "https://octopus-b2b-git-phase1-closure-verification-sanford1.vercel.app");
delete process.env.NEXT_PUBLIC_MOTHER_URL;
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
assert.equal(portalHref("/\\other.example"), null);
assert.equal(portalHref("/account/constructor"), "/dashboard");
assert.equal(portalHref("/account/brand?project=BR%2F01&unknown=2"), "/brand?project=BR%2F01");
assert.equal(portalHref("/account/invitations"), "/account/invitations");
assert.equal(portalHref("/account/dropship/pushed?tab=pricing#old"), "/dropship/pushed?tab=pricing");
for (const [from, to] of [
  ["/account", "/dashboard"], ["/account/kyc", "/verification"],
  ["/account/orders/ABC-12", "/orders/ABC-12"], ["/account/quotes/Q1", "/quotes/Q1"],
  ["/account/dropship/orders/O1", "/dropship/orders/O1"], ["/account/settings/team", "/settings/team"],
  ["/account/dropship/join", "/account/invitations"], ["/signup", "/sign-in"], ["/login", "/sign-in"],
]) {
  assert.equal(legacyRedirect("GET", from, ""), to);
  assert.equal(legacyRedirect("HEAD", from, ""), to);
  assert.equal(legacyRedirect("GET", to, ""), null);
  assert.equal(legacyRedirect("POST", from, ""), null);
}
assert.equal(legacyRedirect("GET", "/account/dropship/pushed", "?f=failed"), "/dropship/pushed?tab=issues");
for (const path of ["/account/invitations", "/shopify/authorise", "/auth/callback", "/sign-in", "/verify-account", "/octo"]) {
  assert.equal(legacyRedirect("GET", path, "?next=/orders"), null);
}
console.log("hosts + mother-links checks passed");

const catalogue = "/account/dropship/catalogue";
for (const method of ["GET","HEAD"]) {
  assert.equal(legacyRedirect(method, catalogue, "?list=1&next=ignored"), "/dropship/pushed?tab=import");
  assert.equal(legacyRedirect(method, catalogue+"/", "?list=1"), "/dropship/pushed?tab=import");
  assert.equal(legacyRedirect(method, catalogue, "?list=0"), "/dropship-catalogue");
  assert.equal(legacyRedirect(method, catalogue+"/ABC", "?list=1"), "/dropship-catalogue/ABC");
}
assert.equal(legacyRedirect("POST",catalogue,"?list=1"),null);
assert.equal(portalHref(catalogue+"?list=1#old"),"/dropship/pushed?tab=import");
const finish="/account/dropship/stores/finish";
assert.equal(portalHref(finish+"?shop=test.myshopify.com&receipt=a%2Bb&extra=x"),"/integrations/shopify/start?shop=test.myshopify.com&receipt=a%2Bb");
assert.equal(portalHref(finish+"?shop=wrong&receipt=test"),"/integrations");
assert.equal(portalHref(finish+"?shop=test.myshopify.com"),"/integrations");
assert.equal(portalHref(finish+"?shop=test.myshopify.com&receipt="+"x".repeat(1025)),"/integrations");
