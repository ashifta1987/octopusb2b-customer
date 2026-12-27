import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import {
  seasons,
  channels,
  sequence,
  day,
  formatDay,
  readPosts,
  starterSeries,
  schedule,
  isSeason,
  exportPlan,
} from "../src/lib/promotion-calendar.ts";
import { validId } from "../src/lib/studio-content.ts";
import { photoAllowed } from "../src/lib/store-marketing.ts";
const item = {
  title: "Dish soap dispenser",
  category: "Kitchen utensils",
  image:
    "https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/product.png",
  priceCents: 2599,
};
const series = starterSeries("New Year", item);
const rows = schedule("2026-12-28", 7, series);
test("twelve occasions, four channels, three durations, any selected category", () => {
  assert.equal(seasons.length, 12);
  for (const season of seasons)
    for (const days of [7, 14, 28])
      for (const x of [item, { title: "Example", category: "Other" }]) {
        const posts = schedule("2026-12-28", days, starterSeries(season, x));
        assert.ok(posts, season);
        assert.deepEqual(
          posts.map((p) => p.channel),
          sequence,
        );
        assert.deepEqual(
          posts.map((p) => channels[p.channel].format),
          ["banner", "portrait", "square", "story"],
        );
        assert.equal(posts[3].date, day("2026-12-28", days - 1));
        assert.equal(new Set(posts.map((p) => p.caption)).size, 4);
        if (x !== item)
          assert.doesNotMatch(JSON.stringify(posts), /dispenser/i);
      }
});
test("calendar dates survive leap years, year rollovers and DST", () => {
  assert.deepEqual(
    rows.map((r) => r.date),
    ["2026-12-28", "2026-12-30", "2027-01-01", "2027-01-03"],
  );
  assert.equal(day("2028-02-28", 1), "2028-02-29");
  assert.equal(day("2027-02-29"), "");
  assert.equal(day("2027-03-28", 1), "2027-03-29");
  assert.match(formatDay("2027-01-01"), /Fri.*Jan/);
  for (const copy of [null, [], series.slice(0, 3), [...series, series[0]]])
    assert.equal(schedule("2027-01-01", 7, copy), undefined);
  assert.equal(schedule("2027-01-01", 42, series), undefined);
});
test("stored posts cannot inject unselected items, prices, contacts, checkout actions or extra events", () => {
  for (const patch of [
    { date: rows[2].date },
    { date: "2026-02-31" },
    { channel: "toString" },
    { product: "xx" },
    { checkout: true },
    { image: "https://example.org" },
    { caption: "Buy now" },
    { label: "$25" },
    { heading: "<script>" },
    { style: "x" },
    { caption: "user@example.test" },
  ])
    assert.equal(
      readPosts([{ ...rows[0], ...patch }, ...rows.slice(1)]),
      undefined,
    );
});
test("all-day iCalendar exports fold UTF-8, escape text, omit merchant IDs, money, attendees and alarms", () => {
  const ics = exportPlan(
    rows,
    "New Year",
    "Kitchen, set; 🔆".repeat(15) + "\nBEGIN:VEVENT",
    "ics",
  );
  assert.equal(ics.split("\r\nBEGIN:VEVENT\r\n").length, 5);
  assert.match(ics, /DTSTART;VALUE=DATE:20261228/);
  assert.match(ics, /DTEND;VALUE=DATE:20270104/);
  assert.ok(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75));
  assert.doesNotMatch(
    ics,
    /ATTENDEE|ORGANIZER|VALARM|2599|priceCents|productIds|checkout|dropship-media/,
  );
  assert.ok(ics.replaceAll("\r\n ", "").includes("Kitchen\\, set\\; 🔆"));
  assert.throws(() => exportPlan([], "New Year", "x", "ics"));
});
test("spreadsheet export quotes commas, normalizes newlines and neutralizes formulas", () => {
  const csv = exportPlan(rows, "New Year", ' =X,"bad"\nnext', "csv");
  assert.equal(csv.trim().split("\r\n").length, 5);
  assert.ok(csv.includes('"\' =X,""bad"" next"'));
  assert.doesNotMatch(
    csv,
    /2599|priceCents|productIds|checkout|dropship-media/,
  );
});
const id = "652ac5a5-272d-48ec-be57-e8c40b98fa54";
const ctx = {
  draft: {},
  season: "New Year",
  product: id,
  seen: item,
  selection: { owner: "u:o", slot: 1, version: 1 },
};
const gen = {
  op: "generate",
  owner: "u:o",
  start: "2026-12-28",
  days: 7,
  brief: "Minimal",
};
function setup() {
  const state = {
    ok: true,
    model: 0,
    rpcs: [],
    user: "u",
    version: 0,
    posts: null,
  };
  const check = async (d, p) =>
    state.ok && p === id ? { checkedAt: "now" } : { error: "Not selected" };
  const deps = {
    validId,
    photoAllowed,
    isSeason,
    day,
    schedule,
    readPosts,
    getViewer: async () => ({
      user: { id: state.user },
      orgIds: ["o"],
      supabase: {
        rpc: async (name, params) => {
          assert.equal(name, "ds_studio_calendar");
          state.rpcs.push(params);
          if (params.p_posts) {
            if (params.p_version !== state.version) return { error: true };
            state.version++;
            state.posts = params.p_posts;
          }
          return { data: { version: state.version, posts: state.posts } };
        },
      },
    }),
    preparePromotion: check,
    prepareCampaign: async (d, p, s, k) =>
      k.version === 1 ? check(d, p) : { error: "Kit changed" },
    requestSeries: async () => {
      state.model++;
      state.after?.();
      return { series };
    },
  };
  const src = readFileSync(
    "src/app/dropship/store-builder/planner-actions.ts",
    "utf8",
  )
    .replace(/^import [\s\S]*?;$/gm, "")
    .replace(/^export /gm, "");
  const run = Function(
    ...Object.keys(deps),
    stripTypeScriptTypes(src) + "\nreturn planner",
  )(...Object.values(deps));
  return { run, state };
}
test("AI, load, save, artwork and export checks fail closed if stock, account or kit changed", async () => {
  const { state, run } = setup();
  for (const bad of [
    { ...ctx, product: "00000000-0000-4000-9000-000000000002" },
    {
      ...ctx,
      seen: {
        ...item,
        image: item.image.replace("dropship-media", "sourcing"),
      },
    },
    { ...ctx, selection: { ...ctx.selection, version: 2 } },
  ]) {
    for (const input of [
      gen,
      { op: "check", owner: "u:o" },
      { op: "load" },
      { op: "save", owner: "u:o", posts: rows, version: 0 },
    ])
      assert.ok((await run(bad, input)).error);
  }
  state.user = "v";
  assert.ok((await run(ctx, gen)).error);
  state.user = "u";
  assert.equal(state.model + state.rpcs.length, 0);
  state.after = () => (state.ok = false);
  assert.ok((await run(ctx, gen)).error);
  assert.equal(state.model, 1);
  assert.equal(state.rpcs.length, 0);
});
test("calendar is separate from store, generation has no writes and stale saves are rejected", async () => {
  const { state, run } = setup();
  assert.deepEqual((await run(ctx, gen)).posts, rows);
  assert.deepEqual(
    (await run({ ...ctx, selection: undefined }, gen)).posts,
    rows,
  );
  assert.equal(state.rpcs.length, 0);
  const input = { op: "save", owner: "u:o", posts: rows, version: 0 };
  assert.equal((await run(ctx, input)).version, 1);
  assert.ok((await run(ctx, input)).error);
  assert.deepEqual((await run(ctx, { op: "load" })).posts, rows);
  assert.equal(state.version, 1);
  assert.doesNotMatch(
    JSON.stringify(state.rpcs),
    /2599|checkout|dropship-media|store_publish|u:o/,
  );
});
