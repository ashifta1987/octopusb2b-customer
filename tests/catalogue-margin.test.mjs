// Run with Node 22.18+ using node --test tests/catalogue-margin.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import {estimate} from "../src/components/catalogue/margin.ts";

test("target prices meet margin and break-even covers rounded transaction fees", () => {
  for (const cost of [1,353,9999,52000]) {
    for (const rate of [0,2.9,15,49.99,80]) {
      for (const target of [0,20,30,50,75]) {
        const r = estimate(cost,true,String(target),String(rate),"0.50","1");
        if (rate+target>=100) {
          assert.ok(r.error);
          continue;
        }
        assert.ok(r.margin+1e-8>=target);
        const net = p => p-Math.round(p*Math.round(rate*100)/10000);
        assert.ok(net(r.breakEven)>=cost+150 && net(r.breakEven-1)<cost+150);
      }
    }
  }
});
test("product price, ad costs, fees and losses", () => {
  assert.equal(estimate(353,true,"30","","","").price,505);
  assert.equal(estimate(353,false,"10","2.9","1.20","0.30").profit,468);
  assert.equal(estimate(853,false,"10","2.9","1.20","0.30").profit,-32);
  for (const val of ["","-1","1.001","abc","100"]) assert.ok(estimate(353,true,val,"","","").error);
});
