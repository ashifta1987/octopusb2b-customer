// Run with Node 20+ against a signed-out customer deployment.
import assert from "node:assert/strict";
import test from "node:test";

const origin = new URL(process.argv[2] || "https://app.octopusb2b.com").origin;
const builder = "/dropship/connected-sites/build";
for (const method of ["GET", "HEAD"]) {
  test(method + " builder preserves only the fixed return path", async () => {
    const entry = new URL(builder, origin);
    entry.searchParams.set("next", "/dashboard");
    entry.searchParams.set("start", "1");
    const response = await fetch(entry, { method, redirect: "manual" });
    assert.equal(response.status, 303);
    const expected = new URL("/sign-in", origin);
    expected.searchParams.set("from", "website");
    expected.searchParams.set("next", builder);
    assert.equal(new URL(response.headers.get("location"), origin).href, expected.href);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  });
}
