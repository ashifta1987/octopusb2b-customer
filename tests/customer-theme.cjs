const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function MockLink({ prefetch, ...props }) {
  return React.createElement("a", props);
}

test("All customer routes inherit the workspace theme without styling menu containers", () => {
  const shell = fs.readFileSync("src/components/shell/Shell.tsx", "utf8");
  assert.match(shell, /<Sidebar[\s\S]*<TopBar compactMobile=\{compactMobile \?\? true\}[\s\S]*<SelectionProvider[\s\S]*<VerificationContent/);
  assert.match(fs.readFileSync("src/components/shell/VerificationContent.tsx", "utf8"), /<main data-journey=[^>]*data-area=[^>]*className="customer-content/);
  const routes = fs.readdirSync("src/app", {recursive:true}).filter(path => path.endsWith("page.tsx"));
  assert.ok(routes.length >= 55);
  for (const path of routes) {
    const page = fs.readFileSync("src/app/"+path, "utf8");
    if (path === "sign-in/page.tsx") {
      assert.match(page, /<main [^>]+>\s*<SignInForm/);
      continue;
    }
    if (!page.includes("return") && page.includes("redirect(")) continue;
    assert.match(page, /<Shell[\s>]|<main className="customer-content/,path);
  }
});

test("Catalogue and filter navigation preserve links, selected state and zero counts", () => {
  const source = fs.readFileSync("src/components/catalogue/parts.tsx","utf8");
  const code = ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const parts = {};
  new Function("exports","require",code)(parts,k=> k==="next/link"?{default:MockLink}:require(k));
  const render=(component,props)=>renderToStaticMarkup(React.createElement(component,props));
  const catalogue=render(parts.CatalogueSwitcher,{active:"dropship"});
  assert.match(catalogue,/href="\/dropshipping" data-catalogue-title="dropshipping" aria-current="page"/);
  assert.equal(catalogue.match(/aria-current/g).length,1);
  assert.deepEqual([...catalogue.matchAll(/href="([^"]+)"/g)].map(match => match[1]), ["/dropshipping", "/sourcing", "/turnkey"]);
  const filters=render(parts.FilterTabs,{tabs:[{href:"/orders",label:"All",on:true,count:0}]});
  assert.match(filters,/bg-navy/);
  assert.match(filters,/>0<\/span>/);
});

test("Only an opted-in signed-in header shows the compact account controls", () => {
  const source = fs.readFileSync("src/components/shell/TopBar.tsx", "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const header = {};
  const stubs = {
    "next/link": { default: MockLink },
    "./LiveBell": { LiveBell: () => null },
    "@/app/auth/actions": { signOut: "/sign-out" },
  };
  new Function("exports", "require", compiled)(header, key => stubs[key] ?? require(key));
  const render = props => renderToStaticMarkup(React.createElement(header.TopBar, props));
  const member = { uid: "example", email: "demo@example.test" };
  const compact = render({ ...member, compactMobile: true });
  assert.match(compact, /data-compact=""/);
  assert.match(compact, /aria-label="My account"/);
  assert.match(compact, /id="mobile-account"[^>]*popover="auto"[\s\S]*Sign out/);
  assert.match(compact, /href="\/search"/);
  assert.match(compact, /href="\/cart"/);
  assert.doesNotMatch(render(member), /data-compact|mobile-account/);
  const guest = render({ compactMobile: true, signInHref: "/sign-in?next=sourcing" });
  assert.doesNotMatch(guest, /data-compact|mobile-account/);
  assert.match(guest, /href="\/sign-in\?next=sourcing"/);
});
