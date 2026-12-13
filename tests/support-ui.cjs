const assert = require("node:assert/strict");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { readFileSync } = require("node:fs");

function component(path, mocks) {
  const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  });
  const result = {};
  new Function("exports", "require", outputText)(result, key => mocks[key] ?? require(key));
  return result;
}

const { TopBar } = component("src/components/shell/TopBar.tsx", {
  "next/link": { default: "a" },
  "@/app/auth/actions": { signOut() {} },
});
const render = props => renderToStaticMarkup(React.createElement(TopBar, props));
const guest = render({ signInHref: "/sign-in?next=/octo" });
assert.equal(guest.match(/>Sign in</g)?.length, 1);
assert.match(guest, /next=\/octo/);
assert.doesNotMatch(guest, /Buyer|Not signed in|Sign out/);
const buyer = render({ email: "test@example.org", name: "Test Buyer" });
assert.match(buyer, /Test Buyer/);
assert.match(buyer, />Buyer</);
assert.match(buyer, /Sign out/);
assert.doesNotMatch(buyer, />Sign in</);
const { NAV, PINNED } = component("src/components/shell/nav.ts", {});
for (const items of [NAV[0].items, PINNED])
  assert.deepEqual(items.slice(0, 2).map(item => item.href), ["/octo", "/dashboard"]);
