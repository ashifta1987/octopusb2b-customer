// Mount the actual TSX in an isolated page with the local production build's CSS.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

module.exports = async function checkSummary(page, width) {
  const styles = await page.locator('link[rel="stylesheet"]').evaluateAll(links => links.map(l => l.href));
  assert(styles.length);
  const css = await Promise.all(styles.map(async url => {
    const response = await page.request.get(url);
    assert(response.ok());
    return response.text();
  }));
  await page.goto("about:blank");
  await page.setContent('<main class="customer-content p-4"><form></form></main>');
  for (const content of css) await page.addStyleTag({content});
  await page.addScriptTag({content: `
    const modules = {"next/link":"a", "next/image":"img"};
    const require = name => modules[name];
    function define(name, factory) {
      const module = {exports:{}};
      factory(module, module.exports, require);
      modules[name] = module.exports;
    }
  `});
  const define = (name, code) => page.addScriptTag({content:
    'define('+JSON.stringify(name)+', function(module,exports,require){\n'+code+'\n});'});
  for (const name of ["react","scheduler","react-dom","react-dom/client"]) {
    const pkg = name.split("/")[0];
    const dir = require("node:path").dirname(require.resolve(pkg+"/package.json"));
    await define(name, fs.readFileSync(dir+"/cjs/"+name.replace("/", "-")+".production.js", "utf8"));
  }
  for (const name of ["Photo","ProductSummary"]) {
    const source = fs.readFileSync("src/components/catalogue/"+name+".tsx","utf8");
    await define("./"+name,ts.transpileModule('import * as React from "react";\n'+source,{
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}
    }).outputText);
  }
  await page.route("https://photo.invalid/**", route => route.request().url().endsWith("ok")
    ? route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30"/>'})
    : route.abort());
  await page.addScriptTag({content:`
    const h = modules.react.createElement;
    const Summary = modules["./ProductSummary"].ProductSummary;
    const form = document.querySelector("form");
    form.onsubmit = e => { e.preventDefault(); form.dataset.submitted="yes"; };
    modules["react-dom/client"].createRoot(form).render(h("div",null,
      h(Summary,{title:"Cable".repeat(60),description:"Braided cable ".repeat(60),image:"https://photo.invalid/ok"},"Qty 2 · Black"),
      h(Summary,{compact:true,title:"Short",image:"https://photo.invalid/broken"}),
      h(Summary,{compact:true,title:"Unlisted"})));
  `});
  const more = page.getByRole("button",{name:"Show more"});
  await more.waitFor({timeout:5000});
  await page.getByRole("img",{name:"Product photo unavailable"}).waitFor({timeout:5000});
  await page.getByRole("img",{name:"No product photo"}).waitFor({timeout:5000});
  await page.waitForFunction(()=>document.querySelector("img")?.naturalWidth>0,null,{timeout:5000});
  const card = page.locator("[data-product-summary]").first();
  const height = (await card.boundingBox()).height;
  assert(height < 240);
  await more.click();
  const less = page.getByRole("button",{name:"Show less"});
  await less.waitFor();
  assert((await card.boundingBox()).height > height);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  await less.click();
  await more.waitFor();
  assert.equal(await page.locator("form").getAttribute("data-submitted"),null);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  console.log("Product summary passed",width);
  await require("./journey-forms.cjs")(page, width, define);
  await require("./my-stores.cjs")(page,width,css);
};
