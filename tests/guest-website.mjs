import assert from "node:assert/strict";
import test from "node:test";
import { verifiedSampleReturn } from "../src/lib/sample-route.ts";
import { guestWebsite, guestHome } from "../src/lib/guest-website.ts";

function guest(path,method="GET") {
  const u=new URL(path,"https://app.octopusb2b.com");
  return guestWebsite(u.pathname,u.searchParams,method);
}
test("guest pages return to the website, with no private order fields",()=>{
  for (const path of ["/","/octo","/orders?email=test","/orders/123","/rfq","/sign-in","/sign-in?next=//other","/settings","/dashboard","/cart"]) {
    assert.equal(guest(path),guestHome);
  }
  assert.equal(guest("/sourcing/linen"),guestHome+"catalogue/sourcing/linen");
  assert.equal(guest("/turnkey/cafe"),guestHome+"catalogue/turnkey/cafe");
  assert.equal(guest("/search?q=chair&receipt=discard"),guestHome+"catalogue/sourcing?q=chair");
  const id="652ac5a5-272d-48ec-be57-e8c40b98fa54";
  assert.equal(guest("/dropshipping/"+id+"/sample/checkout?qty=2&country=gb&service=private&postcode=secret&price=1&variant="+id),
    guestHome+"catalogue/dropshipping/"+id+"?country=GB&qty=2&variant="+id);
});
test("explicit sign-in, auth retries, integrations, APIs and actions remain on the app",()=>{
  for(const path of ["/sign-in?from=website","/sign-in?error=failed","/auth/callback","/verify-account","/integrations/shopify/start","/shopify/authorise","/api/sample-demo/verify","/favicon.ico","/robots.txt"]) {
    assert.equal(guest(path),null);
  }
  assert.equal(guest("/orders","POST"),null);
  assert.equal(guest("/orders","HEAD"),guestHome);
});

test("verification resumes the selected sample without carrying delivery or pricing inputs",()=>{
  const id="652ac5a5-272d-48ec-be57-e8c40b98fa54";
  const safe="/dropshipping/"+id+"/sample/checkout?variant="+id+"&qty=2&country=AU";
  assert.equal(verifiedSampleReturn(safe+"&price=5&postcode=secret&next=/wallet"),safe);
  for(const path of ["https://example.com"+safe,"//example.com"+safe,"/verification?returnTo="+safe,
    "/orders?country=GB",safe.replace("qty=2","qty=6"),safe+"#redirect",null,[safe]]) {
    assert.equal(verifiedSampleReturn(path),null);
  }
});
