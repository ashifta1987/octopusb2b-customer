// node --experimental-strip-types --test tests/rfq-timing.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { draftTiming, neededBy } from "../src/app/rfq/timing.ts";

const now = new Date("2026-12-26T10:00:00Z");
test("choices become a date and readable text", () => {
  assert.deepEqual(neededBy("", "2027-01-01", now), { date: "", text: "" });
  assert.deepEqual(neededBy("immediate", "", now), { date: "2026-12-26", text: "Immediate" });
  assert.deepEqual(neededBy("1_month", "", now), { date: "2027-01-26", text: "Within 1 month (by 2027-01-26)" });
  assert.deepEqual(neededBy("3_months", "", now), { date: "2027-03-26", text: "Within 3 months (by 2027-03-26)" });
  assert.deepEqual(neededBy("custom", "2027-02-10", now), { date: "2027-02-10", text: "2027-02-10" });
});
test("month ends do not spill into the next month", () => {
  assert.equal(neededBy("1_month", "", new Date("2027-01-31T10:00:00Z")).date, "2027-02-28");
  assert.equal(neededBy("3_months", "", new Date("2026-11-30T10:00:00Z")).date, "2027-02-28");
});
test("bad custom dates are refused", () => {
  for (const d of ["", "2027-02-30", "tomorrow", "2026-12-01"]) assert.ok(neededBy("custom", d, now).error);
  assert.ok(neededBy("other", "", now).error);
});
test("older drafts with only a date still show it", () => {
  assert.equal(draftTiming(undefined, "2027-01-01"), "custom");
  assert.equal(draftTiming(undefined, undefined), "");
  assert.equal(draftTiming("", "2027-01-01"), "");
  assert.equal(draftTiming("1_month", ""), "1_month");
});
