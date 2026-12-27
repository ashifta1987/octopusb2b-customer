import test from "node:test";
import assert from "node:assert/strict";
import { stripTypeScriptTypes } from "node:module";
import { readFileSync } from "node:fs";
import {
  sourceFor,
  canMeasure,
  readStats,
  summarize,
  tip,
} from "../src/lib/store-traffic.ts";
import { validHandle } from "../src/lib/hosted-store.ts";
import { photoAllowed } from "../src/lib/store-marketing.ts";
import { appUrl } from "../src/lib/hosts.ts";
const handle = "bbbbbbbb-1000-4000-8000-000000000003",
  origin = "https://app.octopusb2b.com";
const photo =
  "https://qrawnqpxvtjmgncxmffu.supabase.co/storage/v1/object/public/dropship-media/product.png";
const report = {
  status: "ready",
  days: 7,
  end: "2026-01-02",
  sources: { social: 1 },
  products: [{ title: "Dish soap dispenser", views: 2, engaged: 1 }],
  series: [{ day: "2026-01-01", views: 3, engaged: 2, details: 2, visits: 1 }],
};
test("sources use domain boundaries and only same-store links are internal", () => {
  for (const [ref, expected] of [
    ["", "direct"],
    ["data:text/html,test", "direct"],
    ["https://google.co.uk/?q=secret", "search"],
    ["https://m.facebook.com/x", "social"],
    ["https://www.google.com.example.org", "referral"],
    [origin + "/s/" + handle + "/p/1", "internal"],
    [origin + "/s/other", "referral"],
  ])
    assert.equal(sourceFor(ref, origin, handle), expected);
});
test("days roll across years and source counts exclude internal views", () => {
  for (const days of [7, 30, 90]) {
    const stats = readStats({ ...report, days }, days);
    assert.equal(stats.series.length, days);
    assert.equal(stats.series.at(-3).day, "2025-12-31");
    assert.deepEqual(summarize(stats.series), {
      views: 3,
      visits: 1,
      details: 2,
      engaged: 2,
    });
    assert.match(tip(stats), /sample is small/);
  }
});
test("reject invalid dates, duplicate days, impossible totals and non-public fields in sources", () => {
  const row = report.series[0];
  for (const bad of [
    { days: 8 },
    { end: "2026-02-30" },
    { series: [row, row] },
    { series: [{ ...row, day: "2025-11-28" }] },
    { series: [{ ...row, engaged: 4 }] },
    { sources: { social: 1, url: 0 } },
    { sources: { internal: 1 } },
    { sources: { direct: 2 } },
    { products: [] },
  ])
    assert.equal(readStats({ ...report, ...bad }, 7), undefined);
});
test("empty report makes no claim of activity", () => {
  const stats = readStats(
    { ...report, products: [], series: [], sources: {} },
    7,
  );
  assert.equal(summarize(stats.series).views, 0);
  assert.match(tip(stats), /Private previews/);
});
function compile(path, name, deps) {
  const body = stripTypeScriptTypes(
    readFileSync(path, "utf8")
      .replace(/import\b[^;]+;/g, "")
      .replace(/^export /gm, ""),
  );
  return Function(
    ...Object.keys(deps),
    body + "\nreturn " + name,
  )(...Object.values(deps));
}
function track({ nav = {}, doc = {}, env = "production", frame = false } = {}) {
  const messages = [],
    handlers = {},
    timers = new Map();
  const events = {
    addEventListener(k, f) {
      handlers[k] = f;
    },
    removeEventListener(k) {
      delete handlers[k];
    },
  };
  const window = {
    ...events,
    setTimeout(f, d) {
      timers.set(d, f);
      return d;
    },
    clearTimeout(d) {
      timers.delete(d);
    },
  };
  window.top = frame ? {} : window;
  const document = {
    ...events,
    visibilityState: "visible",
    hidden: false,
    referrer: "https://instagram.com/?private=1",
    ...doc,
  };
  let stop;
  class Element {
    closest() {
      return true;
    }
  }
  const render = compile(
    "src/components/store-builder/StoreTraffic.tsx",
    "StoreTraffic",
    {
      window,
      navigator: { doNotTrack: null, userAgent: "Browser", ...nav },
      document,
      fetch: async (url, opts) => messages.push({ url, ...opts }),
      process: { env: { NEXT_PUBLIC_PORTAL_ENV: env } },
      useEffect: (fn) => {
        stop = fn();
      },
      appUrl,
      validHandle,
      sourceFor,
      canMeasure,
      photoAllowed,
      location: { origin },
      Element,
    },
  );
  return {
    messages,
    show: (props = {}) => {
      render({ handle, page: "home", ...props });
      timers.get(0)?.();
    },
    wait: () => timers.get(10000)?.(),
    leave: () => handlers.pagehide?.(),
    hide: () => {
      document.hidden = true;
      handlers.visibilitychange?.();
    },
    click: (trusted) =>
      handlers.click?.({ isTrusted: trusted, target: new Element() }),
    unmount: () => stop?.(),
  };
}
test("no collection on opted-out, hidden, embedded, prerendered, automated or non-main views", () => {
  for (const config of [
    { nav: { doNotTrack: "1" } },
    { nav: { globalPrivacyControl: true } },
    { doc: { hidden: true } },
    { doc: { prerendering: true } },
    { nav: { userAgent: "Googlebot" } },
    { frame: true },
    { env: "development" },
  ]) {
    const t = track(config);
    t.show();
    t.wait();
    t.click(true);
    t.leave();
    t.unmount();
    assert.equal(t.messages.length, 0);
  }
});
test("a short page sends only once on hide without cookies, full referrer or engagement", () => {
  const t = track();
  t.show();
  t.click(false);
  assert.equal(t.messages.length, 0);
  t.hide();
  t.leave();
  t.wait();
  t.unmount();
  assert.equal(t.messages.length, 1);
  const m = t.messages[0];
  assert.equal(m.url, "https://hq.octopusb2b.com/api/v1/store-agent/traffic");
  assert.equal(m.credentials, "omit");
  assert.equal(m.referrerPolicy, "no-referrer");
  assert.deepEqual(JSON.parse(m.body), {
    handle,
    page: "home",
    slot: 0,
    photo: null,
    source: "social",
    engaged: false,
  });
});
test("trusted click and visible time count once each across client navigation", () => {
  const t = track();
  t.show();
  t.click(true);
  t.wait();
  t.unmount();
  t.show({ page: "product", slot: 1, photo });
  t.wait();
  t.leave();
  t.unmount();
  assert.deepEqual(
    t.messages
      .map((m) => JSON.parse(m.body))
      .map((m) => [m.source, m.engaged, m.page]),
    [
      ["social", true, "home"],
      ["internal", true, "product"],
    ],
  );
});
test("product views without an approved dropshipping image are skipped", () => {
  for (const src of ["https://example.org/sourcing.png", null]) {
    const t = track();
    t.show({ page: "product", photo: src });
    t.wait();
    t.leave();
    assert.equal(t.messages.length, 0);
  }
});
test("merchant report rejects ambiguous users and invalid windows before invoking the RPC", async () => {
  let calls = 0;
  const query = (orgIds, user = {}) =>
    compile(
      "src/app/dropship/store-builder/insight-actions.ts",
      "loadInsights",
      {
        getViewer: async () => ({
          orgIds,
          user,
          supabase: {
            rpc: async (name, input) => {
              calls++;
              assert.equal(name, "ds_studio_insights");
              assert.deepEqual(input, { p_days: 7 });
              return { data: report };
            },
          },
        }),
        readStats,
      },
    );
  for (const attempt of [
    query([])(7),
    query(["a", "b"])(7),
    query(["a"], null)(7),
    query(["a"])(8),
  ])
    assert.ok((await attempt).error);
  assert.equal(calls, 0);
  assert.equal((await query(["a"])(7)).status, "ready");
  assert.equal(calls, 1);
});
