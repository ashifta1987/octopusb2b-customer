import test from "node:test";
import assert from "node:assert/strict";
import { stripTypeScriptTypes } from "node:module";
import { readFileSync } from "node:fs";
import {
  checkedPlan,
  buildExperiment,
  evidence,
  compareTraffic,
  matchesBaseline,
} from "../src/lib/store-optimization.ts";
import { readStats, summarize } from "../src/lib/store-traffic.ts";

const daily = (days = 7, details = 1) => {
  const series = Array.from({ length: days }, (_, i) => ({
    day: new Date(Date.UTC(2026, 0, i - days + 3)).toISOString().slice(0, 10),
    views: 10,
    visits: 5,
    details,
    engaged: 4,
  }));
  return readStats(
    {
      status: "ready",
      days,
      end: "2026-01-02",
      series,
      sources: { search: days * 5 },
      products: [
        {
          title: "Dish soap dispenser",
          views: days * details,
          engaged: days * Math.min(2, details),
        },
      ],
    },
    days,
  );
};
const ai = {
  first: "product",
  layout: "intro",
  description: "use",
  channel: "social",
  homepage: "Check the length of your introduction.",
  product: "Try a verified use in the opening line.",
  reach: "Draft a caption about the featured product.",
};
test("plans never accept arbitrary targets, publishing instructions or transactional text", () => {
  assert.deepEqual(checkedPlan(ai), ai);
  for (const patch of [
    { first: "constructor" },
    { first: ["reach"] },
    { layout: "checkout" },
    { description: "source" },
    { channel: "publish" },
    { product: "Buy this now." },
    { reach: "https://example.org" },
    { homepage: "Offer 50% off" },
    { sku: "foreign" },
    { first: null },
  ]) {
    assert.equal(checkedPlan({ ...ai, ...patch }), undefined);
  }
});
test("fallback prioritizes collecting evidence for short histories including a single busy day", () => {
  const s = daily();
  s.series.slice(0, -1).forEach((d) => {
    d.views = 0;
    d.engaged = d.details = d.visits = 0;
  });
  assert.equal(evidence(s).picks.first, "reach");
  assert.equal(compareTraffic(s).recent, undefined);
  assert.match(buildExperiment(s, "homepage", 0).measure, /Collect more/);
});
test("low product view share prioritizes navigation and labels the denominator", () => {
  const s = daily();
  assert.equal(evidence(s).picks.first, "homepage");
  const a = buildExperiment(s, "homepage", 0);
  assert.equal(a.baseline, "7 of 70 (10%)");
  assert.ok(a.tool.startsWith("Content"));
  assert.doesNotMatch(a.brief, /dispenser/);
});
test("product engagement is scoped to the selected eligible row and the brief omits unrelated data", () => {
  const s = daily(7, 5);
  assert.equal(evidence(s).picks.first, "product");
  s.products.push({ title: "Another item", views: 0, engaged: 0 });
  s.email = "private@example.com";
  const snapshot = structuredClone(s);
  const a = buildExperiment(s, "product", 0, ai);
  assert.equal(a.baseline, "14 of 35 (40%)");
  assert.match(a.brief, /Dish soap dispenser/);
  assert.doesNotMatch(a.brief, /Another item|private@/);
  assert.match(a.brief, /AI suggestion/);
  assert.equal(buildExperiment(s, "product", 1).baseline, "No views yet");
  assert.deepEqual(s, snapshot);
});
test("no product, removed row or invalid index produces no experiment", () => {
  const s = daily();
  for (const invalid of [NaN, -1, 1, "0", 0.5])
    assert.equal(buildExperiment(s, "product", invalid), undefined);
  s.products = [];
  for (const area of ["reach", "product", "homepage"])
    assert.equal(buildExperiment(s, area, 0), undefined);
});
test("marketing measures traffic for the suggested channel, not sales or individual posts", () => {
  const s = daily();
  const a = buildExperiment(s, "reach", 0);
  assert.equal(a.baseline, "35");
  assert.equal(a.tool, "SEO");
  assert.match(a.context, /whole store/);
  const b = buildExperiment(s, "reach", 0, ai);
  assert.equal(b.baseline, "0");
  assert.match(b.tool, /planner/);
  assert.doesNotMatch(b.brief, /conversion|revenue|profit/i);
});
test("each comparison spans equal complete UTC days and excludes the current partial day across years", () => {
  for (const [days, size] of [
    [7, 3],
    [30, 7],
    [90, 28],
  ]) {
    const s = daily(days);
    s.series.at(-1).views = 9000;
    const c = compareTraffic(s);
    assert.equal(c.size, size);
    assert.equal(c.previous.views, size * 10);
    assert.equal(c.recent.views, size * 10);
    assert.ok(c.recent.range.endsWith("2026-01-01"));
  }
});
test("no false baseline before first tracked day", () => {
  const s = daily();
  s.series[0].views = 0;
  assert.equal(compareTraffic(s).previous, undefined);
});
test("stale AI output fails even with an unchanged view count", () => {
  const s = daily();
  const counts = {
    ...summarize(s.series),
    days: s.days,
    sources: { search: 35 },
  };
  assert.ok(matchesBaseline(s, counts));
  for (const change of [
    { days: 90 },
    { sources: { social: 35 } },
    { engaged: 22 },
    { visits: 1 },
    { details: 3 },
  ])
    assert.ok(!matchesBaseline(s, { ...counts, ...change }));
});
test("authenticated optimization action forwards only window and mode, and rejects invalid responses", async () => {
  const body = readFileSync(
    "src/app/dropship/store-builder/content-actions.ts",
    "utf8",
  ).split("export async function storeAdvice")[1];
  let calls = 0;
  let result = { source: "openai", advice: ai, baseline: { views: 10 } };
  const run = Function(
    "editor",
    "checkedPlan",
    stripTypeScriptTypes("async function storeAdvice" + body) +
      "\nreturn storeAdvice",
  )(async (req, type) => {
    calls++;
    assert.equal(type, "application/json");
    assert.deepEqual(JSON.parse(req), {
      insights: true,
      days: 7,
      optimize: true,
    });
    return result;
  }, checkedPlan);
  assert.ok((await run(3)).error);
  assert.equal(calls, 0);
  assert.deepEqual((await run(7)).plan, ai);
  result = { ...result, source: "unverified" };
  assert.ok((await run(7)).error);
});
