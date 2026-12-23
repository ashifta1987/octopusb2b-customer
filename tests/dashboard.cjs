const { test } = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const { readFileSync } = require("node:fs");
const { renderToStaticMarkup } = require("react-dom/server");
function load(path, mocks = {}) {
  const e = {};
  const { outputText } = ts.transpileModule(
    readFileSync("src/" + path, "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2022,
      },
    },
  );
  new Function("exports", "require", outputText)(
    e,
    (k) => mocks[k] ?? require(k),
  );
  return e;
}
const metrics = load("app/dashboard/metrics.ts");
test("currency separation, reporting boundaries, incomplete data", async () => {
  assert.deepEqual(
    metrics.totals(
      [
        { currency: " usd ", n: 100 },
        { currency: "AED", n: 50 },
        { currency: "USD", n: 29 },
      ],
      (x) => x.n,
    ),
    [
      ["AED", 50],
      ["USD", 129],
    ],
  );
  const now = Date.now();
  const r = metrics.period(
    30,
    now,
  )(
    [0, 30, 31, 60, 61, -1].map((n) => ({
      created_at: new Date(now - n * metrics.day).toISOString(),
    })),
  );
  assert.equal(r.current.length, 2);
  assert.equal(r.prior.length, 2);
  assert.equal(
    r.bins.reduce((a, b) => a + b),
    2,
  );
  const page = (id, count = 2) => ({ data: [{ id }], count, error: null });
  assert.equal((await metrics.collect(async (i) => page(i))).length, 2);
  assert.equal(await metrics.collect(async () => page(1)), null);
  assert.equal(await metrics.collect(async (i) => page(i, i ? 3 : 2)), null);
  assert.equal(await metrics.collect(async () => ({ error: true })), null);
});
test("guest, single buyer, multi-company, unauthorized selector and partial reads", async () => {
  let viewer = { user: null, orgIds: [] },
    reads = [],
    walletReads = 0;
  const data = load("app/dashboard/data.ts", {
    "./metrics": metrics,
    "@/lib/statement": load("lib/statement.ts"),
    "@/lib/wallet": {
      loadWallet: async () => {
        walletReads++;
        return { currency: "USD", balanceMinor: 12500 };
      },
    },
  });
  const db = {
    from(table) {
      const q = {
        select() {
          return q;
        },
        order() {
          return q;
        },
        range() {
          return q;
        },
        in() {
          return q;
        },
        eq(field, id) {
          if (field.endsWith("org_id")) reads.push([table, field, id]);
          return q;
        },
        returns() {
          if (table === "organizations") return { data: [] };
          if (table === "documents") return { error: true };
          const rows =
            table === "orders"
              ? [
                  {
                    id: "1",
                    code: "PO1",
                    title: "Test order",
                    created_at: new Date().toISOString(),
                    status: "deposit_pending",
                    total_cents: 12300,
                    paid_cents: 300,
                    currency: "AED",
                  },
                ]
              : [];
          return { data: rows, count: rows.length, error: null };
        },
        count: 0,
      };
      return q;
    },
  };
  const Dashboard = load("app/dashboard/page.tsx", {
    "next/link": { default: "a" },
    "@/components/shell/Shell": { Shell: ({ children }) => children, preloadShell: () => {} },
    "@/components/ExpandableSection": { ExpandableSection: ({ children }) => children },
    "@/components/catalogue/Selection": { ProductLists: () => null },
    "@/components/SampleOrders": { SampleOrders: () => null },
    "@/components/states": { NoCompanyState: () => null },
    "@/lib/viewer": { getViewer: async () => ({ ...viewer, supabase: db }) },
    "@/lib/status": load("lib/status.ts"),
    "./data": data,
    "./metrics": metrics,
  }).default;
  const render = async (org) =>
    renderToStaticMarkup(
      await Dashboard({ searchParams: Promise.resolve({ org }) }),
    );
  assert.match(await render(), /Sign in above/);
  assert.equal(reads.length, 0);
  viewer = { user: { email: "buyer@example.com" }, orgIds: ["one"] };
  const html = await render("unknown");
  assert.match(html, /US\$ 125.00/);
  assert.match(html, /AED 120.00/);
  assert.match(html, /Incomplete data for invoices/);
  assert.equal(reads.length, 6);
  assert.ok(reads.every((x) => x[2] === "one"));
  reads = [];
  viewer.orgIds.push("two");
  assert.doesNotMatch(await render("two"), /US\$ 125.00/);
  assert.equal(walletReads, 1);
  assert.ok(reads.every((x) => x[2] === "two"));
  assert.ok(reads.some((x) => x[1] === "rfqs.org_id"));
});
