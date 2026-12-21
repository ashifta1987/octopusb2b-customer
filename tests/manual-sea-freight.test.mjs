// node --experimental-strip-types --test tests/manual-sea-freight.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {orderFreightStage,projectFreightStage,seaHref,seaNotes} from "../src/lib/sea-freight.ts";
import {parseShipment} from "../src/lib/shipment-request.ts";

const order={status:"in_production",delivered_at:null,quote_id:"q",rfq_id:"r",pool_id:null};
test("estimates turn into a separate manual dispatch review",()=>{
  assert.equal(orderFreightStage(order,[]),"estimate");
  for(const status of ["balance_pending","balance_paid","ready_to_ship"]) {
    assert.equal(orderFreightStage({...order,status},[]),"dispatch");
    assert.equal(orderFreightStage({...order,quote_id:null,rfq_id:null,pool_id:"p",status},[{status:"draft"}]),"dispatch");
  }
  for(const status of ["shipped","delivered","closed","disputed","cancelled","unknown"])
    assert.equal(orderFreightStage({...order,status},[]),null);
  assert.equal(orderFreightStage({...order,delivered_at:"today"},[]),null);
  assert.equal(orderFreightStage(order,null),null);
  assert.equal(orderFreightStage(order,[{status:"created"}]),null);
  assert.equal(orderFreightStage({...order,quote_id:null,rfq_id:null},[]),null);
});
test("turnkey stops at handover",()=>{
  assert.equal(projectFreightStage({stage:"production_qc",status:"open"}),"estimate");
  assert.equal(projectFreightStage({stage:"shipment",status:"open"}),"dispatch");
  assert.equal(projectFreightStage({stage:"handover",status:"open"}),null);
  assert.equal(projectFreightStage({stage:"shipment",status:"closed"}),null);
});
test("only references and optional pool quantity in links",()=>{
  assert.equal(seaHref("pool","GB-1",30),"/warehouse/shipment?mode=sea&pool=GB-1&qty=30");
  assert.equal(seaHref("order","ORD-2",55),"/warehouse/shipment?mode=sea&order=ORD-2");
  for (const stage of ["estimate","dispatch"]) {
    const note=seaNotes(stage,"Two cartons",{reference:"Order ORD-2"});
    assert.match(note, /ORD-2/);
    assert.match(note,/delivery time/);
    assert.match(note,stage==="estimate"?/Reconfirm/:/approval before booking/);
  }
});
test("sea never carries the air price into staff requests",()=>{
  for(const country of ["US","GB","DK","FI","IS","NO","SE"]) {
    const f=new FormData();
    for(const [k,v] of Object.entries({country,source:"planned",product:"Cartons",qty:"50",recipient:"Example",
      phone:"+12345678900",street:"1 Example",city:"Example",postcode:"12345",estimateCountry:country,estimate:"USD 50"}))f.set(k,v);
    for(const mode of ["sea","air","review"]){
      f.set("mode",mode);
      assert.equal(parseShipment(f,[country],()=>true).details?.estimate,mode==="air"?"USD 50":"");
    }
  }
});
