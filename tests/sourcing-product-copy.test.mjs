import test from "node:test";
import assert from "node:assert/strict";
import {productCopy} from "../src/app/products/[slug]/product-copy.ts";

test("a supplier's specification list becomes readable rows without changing values", () => {
  const text = "Smart band.\n\nCommercial terms:\n- Contact the factory.\n\nSpecification:\n- ⚬ Form Factor: Screenless\n- ⚬ Timer: 12:30\n- ⚬ Weight: 15 g";
  const {overview, specs} = productCopy(text, false);
  assert.equal(overview, "Smart band.\n\nCommercial terms:\n- Contact the factory.");
  assert.deepEqual(specs, [{name:"Form Factor", value:"Screenless"},{name:"Timer", value:"12:30"},{name:"Weight", value:"15 g"}]);
  assert.deepEqual(productCopy(text, true), {overview:text, specs:[]});
});

test("no parsing of ambiguous text, incomplete fields, or duplicate keys", () => {
  for (const text of [
    null, "", "Specifications available later", "Specification:\n- Colour: red\nImportant notice",
    "Specifications:\n- Colour: red\n- Colour: blue", "Specifications:\nBattery:  ",
  ]) assert.deepEqual(productCopy(text, false), {overview:text,specs:[]});
});

test("supports different supplier bullet markers and line endings", () => {
  const text = "Summary\r\nSPECIFICATIONS:\r\n• Size: S\r\n- Colour: blue";
  assert.deepEqual(productCopy(text, false), {overview:"Summary",specs:[{name:"Size",value:"S"},{name:"Colour",value:"blue"}]});
});
