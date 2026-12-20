import test from "node:test";
import assert from "node:assert/strict";
import { parseShipment, shipmentHref } from "../src/lib/shipment-request.ts";
import { parseTrial, destinations, needsPostcode } from "../src/lib/shipping-parcel.ts";
const data={source:"planned",product:"Navy travel kit",qty:"5",mode:"sea",country:"GB",city:"London",street:"1 Example St",recipient:"Test buyer",phone:"+44 20 1234 1234",estimateCountry:"GB",estimate:"1 kg air"};
const parse=(extra={})=>{
  const form=new FormData();
  for(const [key,value] of Object.entries({...data,...extra})) for(const entry of [value].flat())form.append(key,entry);
  return parseShipment(form,destinations,needsPostcode);
};
test("air trial rejects any freight mode before lookup",()=>{
  const parcel={country:"GB",weightG:100,lengthCm:30,widthCm:12,heightCm:10,battery:false,liquid:false};
  for(const mode of ["sea","review","3pl","road",""])assert.equal(parseTrial(JSON.stringify({...parcel,mode})),null);
  assert.ok(parseTrial(JSON.stringify({...parcel,mode:"air"})));
  assert.ok(parseTrial(JSON.stringify(parcel)));
});
test("estimates only apply to the original air destination",()=>{
  assert.equal(parse().details.estimate,"");
  assert.equal(parse({mode:"review"}).details.estimate,"");
  assert.equal(parse({mode:"air"}).details.estimate,data.estimate);
  assert.equal(parse({mode:"air",country:"AE"}).details.estimate,"");
  assert.equal(shipmentHref("GB","1 kg air"),"/warehouse/shipment?mode=air&country=GB&estimate=1+kg+air");
});
test("delivery, quantity and stock checks",()=>{
  for(const invalid of [{qty:"1.2"},{qty:"0"},{qty:"1e4"},{mode:"book"},{street:" "},{recipient:""},{phone:"invalid"},{country:"ZZ"},{country:"AU"},{source:"stock"}])assert.ok(parse(invalid).error);
  const sku="00000000-0000-4000-a000-000000000001";
  assert.ok(parse({source:"stock",sku:[sku,sku],qty:["1","2"]}).error);
  assert.equal(parse({source:"stock",sku:[sku,sku.slice(0,-1)+"2"],qty:["1","2"]}).details.items.length,2);
});
