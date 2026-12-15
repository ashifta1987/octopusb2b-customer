const assert = require("node:assert/strict");
const test = require("node:test");
const ts = require("typescript");
const source = require("node:fs").readFileSync("src/app/rfq/draft.ts", "utf8");
const api = {};
new Function("exports", ts.transpileModule(source, { compilerOptions: {module: ts.ModuleKind.CommonJS,target: ts.ScriptTarget.ES2022} }).outputText)(api);
test("RFQ drafts cannot restore hidden identity or submission fields", () => {
  const data = new FormData();
  for (const key of ["qty","product_id","idem","org_id"]) data.set(key, "123");
  const values = api.draftFields(data);
  assert.equal(values.qty,"123");
  for (const key of ["product_id","idem","org_id"]) assert.equal(values[key],undefined);
  const raw = JSON.stringify({saved:100,values:{...values,idem:"x"}});
  assert.deepEqual(api.readDraft(raw,101),values);
  assert.equal(api.readDraft(raw,100+8*3600000),null);
  assert.equal(api.readDraft("broken",101),null);
});
