import test from "node:test";
import assert from "node:assert/strict";
import {
  applyBrand,
  contrast,
  fonts,
  markSvg,
  palettes,
  readKit,
  starter,
  symbols,
  usable,
} from "../src/lib/brand-kit.ts";
import { themes, defaults, readDesign } from "../src/lib/store-design.ts";
import { stripTypeScriptTypes } from "node:module";
import { readFileSync } from "node:fs";
const kit = { ...starter(0, 0, "serif"), name: "My kit" };
test("all starter graphics and palettes can be reused with four heading families", () => {
  for (const [index] of symbols.entries())
    for (const [i] of palettes.entries())
      for (const font of Object.keys(fonts)) {
        const recipe = { ...starter(index, i, font), name: "Private" };
        assert.ok(readKit(recipe));
        assert.ok(usable(recipe), JSON.stringify(recipe));
        const svg = markSvg(recipe);
        assert.match(svg, /viewBox="0 0 100 100"/);
        assert.equal((svg.match(/<path/g) || []).length, 2);
        assert.doesNotMatch(svg, /Private|script|href|foreignObject/);
      }
});
test("AI paths are bounded and never permit SVG markup, embedded links, prices or active content", () => {
  for (const patch of [
    { name: "" },
    { name: "<script>" },
    { symbol: "M0 0 Q10 10 Z" },
    { symbol: "M1 2 L500 5 Z" },
    { symbol: "M0 0 L6 7 Z<script>" },
    { symbol: "M10 20 L90 80" },
    { symbol: "M10 20 L90 80 Z".repeat(100) },
    { detail: "https://example.com" },
    { detail: kit.symbol },
    { paper: "url(#abc)" },
    { font: "toString" },
    { checkoutEnabled: true },
    { prices: {} },
  ])
    assert.equal(readKit({ ...kit, ...patch }), undefined);
  assert.throws(() => markSvg({ ...kit, detail: "<image/>" }));
  assert.equal(usable({ ...kit, accent: kit.paper }), false);
  assert.equal(contrast("#000000", "#ffffff"), 21);
});
test("all 50 themes retain structure, headings and content flags after kit application", () => {
  for (const t of themes) {
    const d = defaults(t);
    const result = applyBrand(d, kit);
    assert.deepEqual(result, {
      ...d,
      accent: kit.accent,
      paper: kit.paper,
      font: kit.font,
    });
    assert.deepEqual(readDesign(result), result);
    assert.deepEqual(d, defaults(t));
  }
});
function actions() {
  const state = {
    eligible: true,
    calls: 0,
    writes: 0,
    uploads: 0,
    orgIds: ["one"],
    profile: { ...kit },
  };
  const deps = {
    getViewer: async () => ({
      user: { id: "merchant" },
      orgIds: state.orgIds,
      supabase: {
        rpc: async (name, args) => {
          assert.equal(name, "ds_studio_brand_kit");
          if (args.p_op === "save") {
            state.writes++;
            return { data: { version: args.p_version + 1 } };
          }
          return { data: [{ slot: 1, version: 1, recipe: kit }] };
        },
      },
    }),
    shopperProducts: async () =>
      state.eligible ? { products: [{}] } : { error: "Unavailable" },
    requestBrandConcept: async () => {
      state.calls++;
      if (state.change) state.eligible = false;
      return { kit: state.profile };
    },
    uploadBrand: async () => {
      state.uploads++;
      return { asset: "test" };
    },
    readKit,
    usable,
    plain: (x, n) => typeof x === "string" && x.length <= n,
  };
  const src = readFileSync(
    "src/app/dropship/store-builder/brand-actions.ts",
    "utf8",
  )
    .replace(/^import [\s\S]*?;$/gm, "")
    .replace(/^export /gm, "");
  return {
    state,
    ...Function(
      ...Object.keys(deps),
      stripTypeScriptTypes(src) +
        "\nreturn {loadKits,saveKit,makeKit,attachLogo};",
    )(...Object.values(deps)),
  };
}
test("stale selections block generation, upload, library reads and writes", async () => {
  const { state, makeKit, saveKit, loadKits, attachLogo } = actions();
  state.eligible = false;
  assert.ok((await makeKit({}, "Soft green")).error);
  assert.ok((await saveKit({}, "merchant:one", 1, 0, kit)).error);
  assert.ok((await loadKits({})).error);
  assert.ok(
    (await attachLogo({}, new File(["png"], "logo.png", { type: "image/png" })))
      .error,
  );
  assert.equal(state.writes + state.calls + state.uploads, 0);
  state.eligible = true;
  state.change = true;
  assert.ok((await makeKit({}, "Soft green")).error);
});
test("kit loading and saving require the same merchant and never write the store", async () => {
  const { state, makeKit, saveKit, loadKits } = actions();
  assert.ok((await makeKit({}, "Rounded water drop")).kit);
  assert.ok((await makeKit({}, "https://invalid.example")).error);
  assert.equal(state.calls, 1);
  const { owner, entries } = await loadKits({});
  assert.deepEqual(entries[0].recipe, kit);
  assert.ok((await saveKit({}, owner, 2, 0, kit)).saved);
  state.orgIds = ["different"];
  assert.ok((await saveKit({}, owner, 2, 0, kit)).error);
  assert.equal(state.writes, 1);
  assert.equal(state.uploads, 0);
});
