const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function load(file, mocks = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  Function("exports", "require", code)(exports, name => mocks[name]);
  return exports;
}

const topup = load("src/lib/topup.ts");
function setup() {
  const calls = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: {} } }) },
    rpc: async () => ({ data: { bank: "Example" } }),
  };
  const { requestTopup } = load("src/app/wallet/top-up/actions.ts", {
    "@/lib/topup": topup,
    "next/cache": { revalidatePath: () => {} },
    "@/lib/supabase/server": { createClient: async () => client },
    "@/lib/rpc": { rpc: async (_, name, args) => { calls.push([name, args]); return { data: "id" }; } },
  });
  const form = new FormData();
  form.set("amount", "20.05");
  form.set("method", "bank_transfer");
  form.set("reference", "TU-0123456789ABCDEF0123");
  return { submit: () => requestTopup(null, form), calls, form };
}

test("a bank request records exact cents and a complete transfer reference", async () => {
  const { submit, calls } = setup();
  const result = await submit();
  assert.equal(result.amount, "20.05");
  assert.deepEqual(calls, [["request_topup", { p_amount: 2005, p_method: "bank_transfer", p_reference: "TU-0123456789ABCDEF0123" }]]);
});
test("no card request, fractional cent, below-minimum or truncated reference reaches finance", async () => {
  for (const [field, value] of [["method", "card"], ["method", ""], ["amount", "1.001"], ["amount", ".99"], ["amount", "0.99"], ["amount", "1e2"], ["reference", "TU-XXXX"], ["reference", "x".repeat(65)]]) {
    const { submit, calls, form } = setup();
    form.set(field, value);
    assert.equal((await submit()).ok, false);
    assert.equal(calls.length, 0);
  }
});
