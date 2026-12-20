import test from "node:test";
import assert from "node:assert/strict";
import { shippingMarkets } from "../src/lib/shipping-markets.ts";

test("ten preferred markets then all other destinations by English display name", () => {
  const codes = "AL US AE NL CA GB AU DE FR SA IN ZW AF AX".split(" ");
  const names = new Intl.DisplayNames(["en"], {type:"region"});
  const list = codes.map(code => [code, names.of(code)]);
  for (const selected of ["US","GB","ZW",""]) {
    const {rows,count} = shippingMarkets(list, selected);
    assert.equal(count,10);
    assert.equal(rows[0][0], selected === "US" ? "US" : "GB");
    assert.deepEqual(rows.slice(count).map(r=>r[0]), ["AF","AX","AL","ZW"]);
    assert.deepEqual(new Map(rows),new Map(list));
    assert.equal(rows.length, list.length);
  }
});
test("restricted lists stay restricted, with no duplicates or input changes", () => {
  const rows = [["ZM","Zambia"],["AE","UAE"],["AM","Armenia"],["AE","UAE"]];
  assert.deepEqual(shippingMarkets(rows,"US"),{count:1,rows:[rows[1],rows[2],rows[0]]});
  assert.equal(rows.length,4);
  assert.deepEqual(shippingMarkets([]),{count:0,rows:[]});
});
