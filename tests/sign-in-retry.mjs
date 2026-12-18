import assert from "node:assert/strict";
import test from "node:test";
import { signInRetry } from "../src/lib/account-security.ts";

const origin = "https://app.octopusb2b.com";
test("failed sign-in keeps the requested page and strips provider details", () => {
  const next = "/orders?filter=open&sort=date";
  for (const [message, expected] of [
    [null, "expired"],
    ["OTP expired", "expired"],
    ["missing code verifier", "pkce"],
    ["provider details", "failed"],
  ]) {
    const url = signInRetry(origin, next, message);
    assert.equal(url.origin + url.pathname, origin + "/sign-in");
    assert.deepEqual(Object.fromEntries(url.searchParams), { error: expected, next });
  }
});
test("unsafe or recursive retry destinations fall back to Ask Octo", () => {
  for (const next of ["//example.com", "/verify-account", "https://example.com", "/\\example.com"]) {
    assert.equal(signInRetry(origin, next, "expired").searchParams.get("next"), "/octo");
  }
});
