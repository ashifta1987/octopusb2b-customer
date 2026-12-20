import assert from "node:assert/strict";
import test from "node:test";
import { priceCheckerReturn } from "../src/lib/price-checker-return.ts";
import { destination, signInRetry } from "../src/lib/account-security.ts";

test("price checker survives callback encoding and sign-in retry", () => {
  const origin = "https://app.octopusb2b.com";
  const url = new URL("/sign-in?next=%2Fshipments#shipping-calculator", origin);
  const next = priceCheckerReturn(url.searchParams.get("next"), url.hash);
  const callback = new URL("/auth/callback?next=" + encodeURIComponent(next), origin);
  const target = destination(callback.searchParams.get("next"));
  assert.equal(target, "/shipments#shipping-calculator");
  assert.equal(signInRetry(origin, target, null).searchParams.get("next"), target);
});

test("ignore unrelated fragments and leave other destinations unchanged", () => {
  for (const next of [null, "/orders", "/shipments#shipping-calculator", "/shipments?status=open"]) {
    assert.equal(priceCheckerReturn(next, "#shipping-calculator"), next);
  }
  for (const hash of ["", "#other", "#access_token=example"]) {
    assert.equal(priceCheckerReturn("/shipments", hash), "/shipments");
  }
});
