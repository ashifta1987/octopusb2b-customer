import assert from "node:assert/strict";
import { appOrigin, appUrl, appHost } from "../src/lib/hosts.ts";
import { refColumn } from "../src/lib/record-ref.ts";
import { legacyRedirect, portalHref } from "../src/lib/mother-links.ts";

assert.equal(appOrigin("hq", "production"), "https://hq.octopusb2b.com");
assert.equal(appOrigin("hq", "preview"), "https://octopus-b2b-git-staging-sanford1.vercel.app");
assert.equal(appOrigin("hq", undefined), "https://octopus-b2b-git-staging-sanford1.vercel.app");
assert.equal(appOrigin("shopify", "production"), "https://shopify.octopusb2b.com");
assert.equal(appOrigin("shopify", "preview"), "https://shopify.staging.hostoctopus.com");
assert.equal(appOrigin("customer", "production"), "https://app.octopusb2b.com");
assert.equal(appOrigin("customer", "preview"), "https://app.staging.hostoctopus.com");
process.env.NEXT_PUBLIC_MOTHER_URL = "https://staging.hostoctopus.com";
assert.equal(appOrigin("hq", "production"), "https://hq.octopusb2b.com");
assert.equal(appOrigin("hq", "preview"), "https://staging.hostoctopus.com");
process.env.NEXT_PUBLIC_MOTHER_URL = "https://other.example";
assert.equal(appOrigin("hq", "production"), "https://hq.octopusb2b.com");
assert.equal(appOrigin("hq", "preview"), "https://octopus-b2b-git-staging-sanford1.vercel.app");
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
assert.equal(portalHref("/shop/products"), "/sourcing");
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
// Links carried by notifications must open the record, not a list.
for (const [from, to] of [
  ["/account/sourcing/0f3a0000-0000-4000-8000-000000000001", "/requests/0f3a0000-0000-4000-8000-000000000001"],
  ["/account/requests/RFQ-1012", "/requests/RFQ-1012"], ["/account/rfqs", "/requests"],
  ["/account/turnkey/TKP-10001", "/turnkey-projects?project=TKP-10001"], ["/account/turnkey", "/turnkey-projects"],
  ["/shop/pools/POOL-1008", "/pools/POOL-1008"], ["/shop/turnkey/gym", "/turnkey"],
]) assert.equal(portalHref(from), to);
assert.equal(refColumn("0f3a0000-0000-4000-8000-000000000001", "code"), "id");
assert.equal(refColumn("ORD-1001", "code"), "code");
assert.equal(refColumn("DSO-100011", "order_number"), "order_number");
console.log("hosts + mother-links checks passed");
