import assert from "node:assert/strict";
import { callingPrefix, internationalPhone, localInput } from "../src/app/verification/phone.ts";
import { countries } from "../src/app/verification/countries.ts";

for (const [code] of countries) {
  if (["AQ","BV","TF","HM","PN","GS","UM"].includes(code)) continue;
  assert.match(callingPrefix(code), /^\+\d+$/);
}
assert.equal(callingPrefix("IN"), "+91");
assert.equal(callingPrefix("AE"), "+971");
assert.equal(localInput("IN", "+91 98765 43210"), "9876543210");
assert.equal(localInput("AE", "00971 50 123 4567"), "501234567");
assert.equal(internationalPhone("IN", "9876543210"), "+919876543210");
assert.equal(internationalPhone("IN", "+91 98765 43210"), "+919876543210");
assert.equal(internationalPhone("AE", "0501234567"), "+971501234567");
assert.equal(internationalPhone("IN", "+971501234567"), null);
assert.equal(internationalPhone("IN", "123"), null);
assert.equal(internationalPhone("IN", "abc"), null);
assert.equal(internationalPhone("AQ", "+919876543210"), "+919876543210");
