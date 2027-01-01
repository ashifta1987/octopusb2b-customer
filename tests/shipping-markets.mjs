import test from "node:test";
import assert from "node:assert/strict";
import { shippingMarkets } from "../src/lib/shipping-markets.ts";

test("five preferred markets then all other destinations by English display name", () => {
  const codes = "AL NZ US AE NL CA GB AU DE FR SA IN ZW AF AX".split(" ");
  const names = new Intl.DisplayNames(["en"], {type:"region"});
  const list = codes.map(code => [code, names.of(code)]);
  for (const selected of ["US","GB","ZW",""]) {
    const {rows,count} = shippingMarkets(list, selected);
    assert.equal(count,5);
    assert.deepEqual(rows.slice(0,count).map(r=>r[0]), ["US","GB","AU","NZ","CA"]);
    assert.deepEqual(rows.slice(count).map(r=>r[0]), ["AF","AX","AL","FR","DE","IN","NL","SA","AE","ZW"]);
    assert.deepEqual(new Map(rows),new Map(list));
    assert.equal(rows.length, list.length);
  }
});
test("restricted lists stay restricted, with no duplicates or input changes", () => {
  const rows = [["ZM","Zambia"],["AE","UAE"],["AM","Armenia"],["AE","UAE"]];
  assert.deepEqual(shippingMarkets(rows,"US"),{count:0,rows:[rows[2],rows[1],rows[0]]});
  assert.equal(rows.length,4);
  assert.deepEqual(shippingMarkets([]),{count:0,rows:[]});
});
