const assert = require("node:assert/strict");
const cases = require("./storefront-cases.json");

module.exports = async function storefront(page, base) {
  assert.equal(new URL(base).origin, "http://localhost:3000");
  for (const {path, text, enquire} of cases) {
    await page.goto(base + path, {waitUntil: "load"});
    assert.equal(page.url(), base + path);
    // Next can stream the not-found boundary after the initial load event.
    await page.getByText(text[0], {exact: true}).first().waitFor({state: "visible", timeout: 10000});
    const body = await page.locator("body").innerText();
    for (const phrase of text) assert.ok(body.includes(phrase), path + " missing " + phrase);
    assert.equal(await page.locator('a[href^="mailto:store@example.invalid?subject="]').count(), Number(enquire));
    assert.equal(await page.locator('form, a[href*="/checkout"], a[href*="/cart"], iframe').count(), 0);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), path);
    if (path===cases[0].path) {
      for (const product of cases.slice(1,3))
        assert.equal(await page.locator('a[href="'+product.path+'"]').count(), 1);
    }
    console.log("Storefront", page.viewportSize().width, path, "ok");
  }
};
