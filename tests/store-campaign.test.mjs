import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { motifs, readCampaign } from "../src/lib/store-campaign.ts";
import { paintArt } from "../src/lib/marketing-art.ts";
import { formats, photoAllowed } from "../src/lib/store-marketing.ts";
import { starter, usable } from "../src/lib/brand-kit.ts";
import { defaults, themes } from "../src/lib/store-design.ts";
const id = "652ac5a5-272d-48ec-be57-e8c40b98fa54",
  seen = {
    image:
      "https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/photo.png",
    priceCents: 2599,
    title: "Dish soap dispenser",
  };
const selection = { owner: "private", slot: 1, version: 3 },
  kit = { ...starter(0, 0, "serif"), name: "Secret kit label" };
const campaign = {
  heading: "A tidier sink",
  label: "Kitchen edit",
  style: "ribbon",
  motif: "arch",
  caption: "Meet the dish soap dispenser.",
};
function actions() {
  const state = {
    calls: 0,
    checks: 0,
    active: true,
    entry: { slot: 1, version: 3, recipe: kit },
    response: campaign,
  };
  const deps = {
    readCampaign,
    usable,
    photoAllowed,
    loadKits: async () => ({ owner: "private", entries: [{ ...state.entry }] }),
    preparePromotion: async (d, p, brief, s) => {
      state.checks++;
      assert.equal(brief, undefined);
      return state.active &&
        p === id &&
        seen.image === s.image &&
        seen.priceCents === s.priceCents
        ? { checkedAt: "now" }
        : { error: "changed" };
    },
    requestCampaign: async (...args) => {
      assert.deepEqual(args, [id, 1, 3, "Natural"]);
      state.calls++;
      state.after?.();
      return { campaign: state.response };
    },
  };
  const source = readFileSync(
    "src/app/dropship/store-builder/campaign-actions.ts",
    "utf8",
  )
    .replace(/^import [\s\S]*?;$/gm, "")
    .replace(/^export /gm, "");
  const run = Function(
    ...Object.keys(deps),
    stripTypeScriptTypes(source) + "\nreturn prepareCampaign;",
  )(...Object.values(deps));
  return { state, run };
}
test("kit and listing eligibility gate generation, previews, downloads and application", async () => {
  const { state, run } = actions();
  assert.deepEqual(await run({}, id, seen, selection), { checkedAt: "now" });
  for (const patch of [{ owner: "other" }, { slot: 2 }, { version: 2 }])
    assert.ok(
      (await run({}, id, seen, { ...selection, ...patch }, "Natural")).error,
    );
  for (const patch of [
    { image: seen.image.replace("dropship-media", "sourcing") },
    { priceCents: 99 },
  ])
    assert.ok(
      (await run({}, id, { ...seen, ...patch }, selection, "Natural")).error,
    );
  assert.ok((await run({}, "other", seen, selection, "Natural")).error);
  state.active = false;
  assert.ok((await run({}, id, seen, selection, "Natural")).error);
  assert.equal(state.calls, 0);
});
test("successful generation rechecks stock and saved kit, discards stale output", async () => {
  const { state, run } = actions();
  const make = () => run({}, id, seen, selection, "Natural");
  assert.deepEqual(await make(), { checkedAt: "now", campaign });
  assert.equal(state.checks, 2);
  assert.equal(state.calls, 1);
  state.after = () => (state.active = false);
  assert.ok((await make()).error);
  state.active = true;
  state.after = () => state.entry.version++;
  assert.ok((await make()).error);
});
test("model data cannot change a photo, add checkout, invent an offer or change kit colours", async () => {
  for (const patch of [
    { image: "x" },
    { checkout: true },
    { caption: "Buy now" },
    { heading: "50% off" },
    { accent: "#000000" },
    { motif: "toString" },
    { label: "<svg>" },
  ])
    assert.equal(readCampaign({ ...campaign, ...patch }), undefined);
});
test("all four formats and three motifs draw the two saved paths, kit font, palette and original product photo only", async () => {
  globalThis.Image = class {
    naturalWidth = 640;
    naturalHeight = 480;
    async decode() {}
  };
  globalThis.Path2D = class {
    constructor(path) {
      this.path = path;
    }
  };
  try {
    assert.equal(Object.keys(formats).length, 4);
    for (const format of Object.keys(formats))
      for (const motif of Object.keys(motifs))
        for (const style of ["spotlight", "editorial", "ribbon"]) {
          const images = [],
            paths = [],
            text = [],
            colors = [];
          const ctx = new Proxy(
            {
              measureText: (t) => ({ width: t.length * 30 }),
              drawImage: (...a) => images.push(a),
              fill: (path) => {
                if (path) paths.push(path.path);
              },
              fillText(t) {
                text.push([t, this.font]);
              },
            },
            {
              get: (obj, k) => obj[k] ?? (() => {}),
              set: (obj, k, v) => {
                if (k === "fillStyle") colors.push(v);
                obj[k] = v;
                return true;
              },
            },
          );
          const canvas = {
            getContext: () => ctx,
            toBlob: (f, type) => f(new Blob(["png"], { type })),
          };
          const art = {
            format,
            motif,
            brand: "Zayad",
            logo: "old",
            kit,
            design: defaults(themes[1]),
            photo: seen.image,
            price: 2599,
            includePrice: false,
            market: "GB",
            category: "Kitchen",
            promo: { ...campaign, style, product: id },
          };
          const result = await paintArt(canvas, art);
          assert.equal(result.type, "image/png");
          assert.equal(canvas.width, formats[format].width);
          assert.equal(canvas.height, formats[format].height);
          assert.equal(images.length, 1);
          assert.equal(images[0][0].src, seen.image);
          assert.ok(Math.abs(images[0][3] / images[0][4] - 4 / 3) < 0.001);
          assert.deepEqual(paths, [kit.symbol, kit.detail]);
          assert.ok(
            colors.includes(kit.accent) &&
              colors.includes(kit.highlight) &&
              colors.includes(kit.paper),
          );
          assert.ok(
            text.some(
              ([t, font]) => t.includes("tidier") && font.includes("Georgia"),
            ),
          );
          assert.doesNotMatch(
            JSON.stringify(text),
            /private|Secret kit|2599|25\.99|652ac5a5/,
          );
        }
  } finally {
    delete globalThis.Image;
    delete globalThis.Path2D;
  }
});
