import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formats,
  picks,
  ideas,
  photoAllowed,
  creativeName,
  matchesListing,
} from "../src/lib/store-marketing.ts";
import { linesFor, paintArt } from "../src/lib/marketing-art.ts";
import { defaults, themes } from "../src/lib/store-design.ts";
const id = "652ac5a5-272d-48ec-be57-e8c40b98fa54";
const photo =
  "https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/item.png";
const item = {
  id,
  image: photo,
  title: "Press type dishwashing liquid storage box",
  category: "Kitchen utensils",
  priceCents: 2599,
  available: true,
};
const other = {
  ...item,
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  category: "Electronics",
  title: "Other product",
};
test("recommendations use only selected categories and respond to assortment size", () => {
  const rec = picks([id], [other, item]);
  assert.deepEqual(
    rec.options.map((x) => x.id),
    ["linen", "porcelain", "harbour"],
  );
  assert.equal(picks([other.id], [item, other]).options[0].id, "circuit");
  assert.equal(picks([id, other.id], [item, other]).group, "Mixed collection");
  const many = Array.from({ length: 6 }, (_, i) => ({
    ...item,
    id: id.slice(0, -1) + i,
  }));
  assert.equal(
    picks(
      many.map((i) => i.id),
      many,
    ).options[0].id,
    "ledger",
  );
  assert.match(ideas(item).headline, /sink/);
  for (const category of [
    "Kitchen",
    "Sport",
    "Beauty",
    "Toys",
    "Plants",
    "Clothing",
    "Tech",
    "Other",
  ]) {
    const input = { ...item, title: "Example", category };
    assert.equal(new Set(picks([id], [input]).options).size, 3);
    assert.ok(ideas(input).brief.length <= 130);
  }
});
test("missing, duplicated and unavailable selections cannot generate suggestions", () => {
  for (const ids of [[], [id, id], [other.id]])
    assert.equal(picks(ids, [item]), undefined);
  for (const patch of [
    { image: null },
    { priceCents: 0 },
    { available: false },
  ])
    assert.equal(picks([id], [{ ...item, ...patch }]), undefined);
  for (const patch of [
    { image: null },
    { image: photo + "2" },
    { title: "new" },
    { priceCents: 2299 },
    { available: false },
  ])
    assert.equal(matchesListing({ ...item, ...patch }, item), false);
  assert.ok(matchesListing(item, item));
});
test("artwork accepts only approved main dropshipping media, and names exclude path characters", () => {
  assert.ok(photoAllowed(photo));
  for (const s of [
    photo.replace("dropship-media", "sourcing"),
    photo + "?bad",
    photo.replace("item", "../item"),
    photo.replace("item.png", "test.svg"),
    "https://example.org/x.png",
  ])
    assert.equal(photoAllowed(s), false);
  assert.equal(
    creativeName("../../Zayad store", "story"),
    "zayad-store-story.png",
  );
  assert.equal(creativeName("", "square"), "store-square.png");
});
test("text fitting splits long words and preserves Unicode", () => {
  const text = "One exceedinglylongword 🍋";
  const lines = linesFor(text, (s) => Array.from(s).length, 5);
  assert.ok(lines.every((s) => Array.from(s).length <= 5));
  assert.equal(lines.join(""), text.replaceAll(" ", ""));
});
test("three PNG formats use unaltered photo proportions, brand, heading and optional saved retail, across styles", async () => {
  globalThis.Image = class {
    naturalWidth = 2048;
    naturalHeight = 1024;
    async decode() {}
  };
  try {
    for (const [format, size] of Object.entries(formats))
      for (const style of ["editorial", "spotlight", "ribbon"])
        for (const includePrice of [true, false]) {
          const labels = [],
            images = [];
          const ctx = new Proxy(
            {
              measureText: (s) => ({ width: s.length * 34 }),
              fillText: (s) => labels.push(s),
              drawImage: (...args) => images.push(args),
            },
            { get: (t, k) => t[k] ?? (() => {}) },
          );
          const canvas = {
            getContext: () => ctx,
            toBlob: (callback, mime) =>
              callback(new Blob(["sample"], { type: mime })),
          };
          const blob = await paintArt(canvas, {
            format,
            includePrice,
            photo,
            brand: "Zayad store",
            logo: "",
            category: "Kitchen",
            price: 2599,
            market: "GB",
            promo: {
              heading: "A tidier kitchen sink",
              label: "In focus",
              style,
              product: id,
            },
            design: defaults(themes[1]),
          });
          assert.equal(blob.type, "image/png");
          assert.deepEqual(
            [canvas.width, canvas.height],
            [size.width, size.height],
          );
          assert.equal(images.length, 1);
          assert.equal(images[0][0].src, photo);
          assert.equal(images[0][3] / images[0][4], 2);
          assert.ok(labels.includes("Zayad store"));
          assert.equal(
            labels.join(" ").includes("$25.99 USD · GB"),
            includePrice,
          );
          assert.ok(!labels.join(" ").includes(id));
        }
  } finally {
    delete globalThis.Image;
  }
});
