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
  "./LiveBell": { LiveBell: () => null },
  "next/link": { default: "a" },
  "@/app/auth/actions": { signOut() {} },
});
const render = props => renderToStaticMarkup(React.createElement(TopBar, props));
const guest = render({ signInHref: "/sign-in?next=/octo" });
assert.equal(guest.match(/>Sign in</g)?.length, 1);
assert.match(guest, /next=\/octo/);
assert.doesNotMatch(guest, /Buyer|Not signed in|Sign out/);
const buyer = render({ email: "test@example.org", name: "Test Buyer", role: "Buyer" });
assert.match(buyer, /Test Buyer/);
assert.match(buyer, />Buyer</);
assert.match(buyer, /Sign out/);
assert.doesNotMatch(buyer, />Sign in</);
const { NAV, PINNED } = component("src/components/shell/nav.ts", {});
for (const items of [NAV[0].items, PINNED])
  assert.deepEqual(items.slice(0, 2).map(item => item.href), ["/octo", "/dashboard"]);

const Finder = component("src/app/octo/Finder.tsx", {
  "next/link": { default: "a" },
  "@/components/OctoBanner": { OctoBanner: () => null },
  react: { useState: () => [mode, () => {}] },
}).default;
let mode = 0;
const finder = () => renderToStaticMarkup(React.createElement(Finder, { guest: false }, "Draft message"));
for (const [index, path] of ["/sourcing", "/dropshipping", "/turnkey"].entries()) {
  mode = index;
  const markup = finder();
  assert.ok(markup.includes('action="' + path + '"'));
  assert.match(markup, /name="q"/);
  assert.equal(markup.match(/aria-pressed="true"/g)?.length, 1);
  assert.ok(markup.includes('aria-pressed="true">' + path[1].toUpperCase() + path.slice(2) + '</button>'));
  assert.match(markup, /Draft message/);
}
assert.match(readFileSync("next.config.ts", "utf8"), /source: "\/", destination: "\/octo"/);
const callback = readFileSync("src/app/auth/callback/route.ts", "utf8");
assert.ok(callback.includes('return "/octo"'));
assert.ok(callback.includes("invitation ?? next"));

for (let choice = 0; choice < 5; choice++) {
  const Welcome = component("src/app/octo/Welcome.tsx", {
    "next/link": { default: "a" },
    react: { useState: () => [choice, () => {}] },
  }).default;
  const markup = renderToStaticMarkup(React.createElement(Welcome, { guest: true }));
  assert.match(markup, /aria-live="polite"/);
  assert.match(markup, /aria-pressed="true"/);
  assert.match(markup, /href="\//);
}

const octo = readFileSync("src/app/octo/page.tsx", "utf8");
assert.match(octo, /<Shell signInHref="\/sign-in\?next=\/octo">[\s\S]*<Finder[\s\S]*<\/Shell>/);
assert.doesNotMatch(octo, /<TopBar|<nav /);
