import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { NAV, sectionFor } from "../src/components/shell/nav.ts";
import { portalHref } from "../src/lib/mother-links.ts";
import { amount, issued, period, statementCSV, statementLines } from "../src/lib/statement.ts";
import { invoiceState } from "../src/lib/status.ts";

test("all workspace sections lead to real pages, nested links highlight the right module",()=>{
  assert.deepEqual(NAV.map(x=>x.group),["Home","Catalogues","Sourcing","Commerce","Manufacturing","Logistics","Finance","Account","Support"]);
  const links=NAV.flatMap(x=>x.items.map(i=>i.href));
  assert.equal(links[0],"/octo");
  assert.equal(new Set(links).size,links.length);
  for(const href of links){
    const page = ({"/sourcing":"/products","/dropshipping":"/dropship-catalogue"})[href] ?? href;
    assert.ok(existsSync("src/app"+page+"/page.tsx"),href);
    assert.equal(sectionFor(href).href,href);
  }
  assert.equal(sectionFor("/documents/abc").label,"Documents");
  assert.equal(sectionFor("/settings/team").label,"Team");
  assert.equal(sectionFor("/account/invitations").label,"Team");
  assert.equal(sectionFor("/rfq").label,"Quote requests");
  for(const [path,target] of [["/account/shipments/SHP-1","/shipments/SHP-1"],["/account/orders/approvals","/orders/approvals"],["/account/payments","/pay"],["/account/documents/abc","/documents/abc"]]){
    assert.equal(portalHref(path),target);
  }
});
const line={date:"2025-01-03T01:00:00+01:00",entry:"1",credit:"0",debit:"25"};
const statement={month:"2025-01",currency:"USD",opening:"9007199254740993",closing:"9007199254740968",lines:[line]};
test("statements use exact cents, UTC dates, matched opening and closing balances",()=>{
  assert.equal(amount(-6n),"-0.06");
  assert.equal(statementLines(statement)[0].balance,"90071992547409.68");
  assert.equal(statementCSV(statement),[
    "UTC date,Entry,Currency,Debit,Credit,Balance",
    "2025-01,Opening,USD,,,90071992547409.93",
    "2025-01-03T00:00:00.000Z,1,USD,0.25,0.00,90071992547409.68",
    "2025-01,Closing,USD,,,90071992547409.68",""
  ].join("\r\n"));
  assert.equal(statementLines({...statement,opening:"0",closing:"0",lines:[]}).length,0);
});
test("invalid months, inconsistent entries and unbalanced downloads are rejected",()=>{
  assert.equal(period("2025-02",new Date("2025-01-31T23:59Z")),false);
  for(const bad of ["2025-00","2025-13","2025-2","2025-01,123"])assert.equal(period(bad),false);
  for(const change of [{currency:"=SUM"},{closing:"100"},{lines:[line,line]},
     ...[{date:"2025-02-03"},{debit:"-9"},{credit:"20"},{entry:"=CMD"}].map(x=>({lines:[{...line,...x}]}))]){
    assert.throws(()=>statementCSV({...statement,...change}));
  }
});
test("only released documents are available and receipts do not add to unpaid invoices",()=>{
  for(const s of ["draft","void","VOIDED","withdrawn","cancelled","unreleased","",null])assert.equal(issued(s),false);
  for(const s of ["paid","issued","partially_paid","invoiced"])assert.equal(issued(s),true);
  const invoice={paid_cents:20,amount_cents:200,due_at:null,doc_type:"commercial_invoice",status:"issued"};
  assert.equal(invoiceState(invoice).label,"Part paid");
  assert.equal(invoiceState({...invoice,doc_type:"receipt"}).label,"Paid");
  assert.equal(invoiceState({...invoice,status:"paid"}).label,"Paid");
});
