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
    if(path===cases[0].path){
      const add=page.getByRole("button",{name:"Add to Cart — Soap tray"});
      assert.ok(await page.getByRole("button",{name:"Unavailable — Cable"}).isDisabled());
      await add.click();
      await add.click();
      assert.equal(page.url(),base+path);
      const cart=page.getByRole("link",{name:"Cart (2)",exact:true});
      await cart.waitFor();
      assert.equal(await cart.locator("svg").count(),1);
      await cart.click();
      await page.getByText("$51.98 USD",{exact:true}).waitFor();
      await page.getByRole("button",{name:"Remove",exact:true}).click();
      await page.getByRole("link",{name:"Cart (0)",exact:true}).waitFor();
    }
    if(path===cases[1].path){
      const click=name=>page.getByRole('button',{name,exact:true}).click();
      await click("Add to Cart");
      await click("Increase quantity");
      await page.getByText("$51.98 USD",{exact:true}).waitFor();
      await page.getByRole("link",{name:"Checkout",exact:true}).click();
      await page.getByLabel("Full name").fill("Preview");
      await page.getByLabel("Email",{exact:true}).fill("sample@example.invalid");
      await page.getByLabel("Street address").fill("1 Test Street");
      await page.getByLabel("City").fill("London");
      await click("Review order");
      assert.ok(await page.getByRole("button",{name:"Place order unavailable"}).isDisabled());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.goto(base+path);
      await click("Buy Now");
      await page.getByText("$25.99 USD",{exact:true}).waitFor();
      await page.getByText("Back to product",{exact:true}).click();
      await page.getByRole("link",{name:"Cart (2)",exact:true}).click();
      await click("Remove");
      await page.getByText("Browse products",{exact:true}).waitFor();
    }
    console.log("Storefront", page.viewportSize().width, path, "ok");
  }
};
