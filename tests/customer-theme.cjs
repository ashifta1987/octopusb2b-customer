const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

test("All customer routes inherit the workspace theme without styling menu containers", () => {
  const shell = fs.readFileSync("src/components/shell/Shell.tsx", "utf8");
  assert.match(shell, /<Sidebar[\s\S]*<TopBar[\s\S]*<TabStrip[\s\S]*<VerificationContent/);
  const content = fs.readFileSync("src/components/shell/VerificationContent.tsx", "utf8");
  assert.match(content, /<main className="customer-content/);
  const routes = fs.readdirSync("src/app", {recursive:true}).filter(path => path.endsWith("page.tsx"));
  assert.ok(routes.length >= 55);
  for (const path of routes) {
    const page = fs.readFileSync("src/app/"+path, "utf8");
    if (["account/brand/page.tsx", "account/dropship/pushed/page.tsx", "sample/page.tsx"].includes(path)) {
      assert.match(page, /redirect\(/, path);
      assert.doesNotMatch(page, /<main|<div/, path);
      continue;
    }
    if (path === "verify-account/page.tsx") {
      assert.match(page, /<main[^>]*>[\s\S]*<SecurityControls verify/, path);
      continue;
    }
    assert.match(page, /<Shell[\s>]|<main className="customer-content/,path);
  }
});

test("Catalogue and filter navigation preserve links, selected state and zero counts", () => {
  const source = fs.readFileSync("src/components/catalogue/parts.tsx","utf8");
  const code = ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const parts = {};
  new Function("exports","require",code)(parts,k=> k==="next/link"?{default:"a"}:require(k));
  const render=(component,props)=>renderToStaticMarkup(React.createElement(component,props));
  const catalogue=render(parts.CatalogueSwitcher,{active:"dropship"});
  assert.match(catalogue,/href="\/dropship-catalogue" aria-current="page"/);
  assert.equal(catalogue.match(/aria-current/g).length,1);
  assert.equal(catalogue.match(/href=/g).length,3);
  const filters=render(parts.FilterTabs,{tabs:[{href:"/orders",label:"All",on:true,count:0}]});
  assert.match(filters,/bg-navy/);
  assert.match(filters,/>0<\/span>/);
});
