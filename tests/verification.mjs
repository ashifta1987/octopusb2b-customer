import test from "node:test";
import assert from "node:assert/strict";
import {documentsFor, expiryError, statusLabels} from "../src/app/verification/requirements.ts";
import {verificationNotice} from "../src/components/shell/verification-notice.ts";
import {currentKyc} from "../src/lib/current-kyc.ts";

test("all nine states have a label, and only approval clears the verification message",()=>{
  assert.equal(Object.keys(statusLabels).length,9);
  for (const state of Object.keys(statusLabels)) assert.equal(verificationNotice(state,true)===null,state==="verified");
  assert.equal(verificationNotice("draft",true).link,"Continue draft");
  assert.equal(verificationNotice("suspended",true).link,"View status");
});
test("country guidance preserves both certificates",()=>{
  assert.match(documentsFor("AE").business_registration,/licence/);
  assert.match(documentsFor("IN").tax_registration,/GST/);
  assert.equal(Object.keys(documentsFor("ZA")).length,3);
});
test("validity is inclusive and a replacement needs a fresh expiry declaration",()=>{
  const docs={business_registration:"b",tax_registration:"t",business_registration_expiry:"none",tax_registration_expiry:"2027-01-01"};
  assert.equal(expiryError(docs,"2027-01-01"),"");
  assert.match(expiryError(docs,"2027-01-02"),/expired/);
  assert.match(expiryError({...docs,authorised_id:"a"},"2027-01-01"),/expiry/);
  assert.match(expiryError({...docs,business_registration:""},"2027-01-01"),/certificates/);
});
test("stale approval cannot authorize Shopify",()=>{
  const company={kyc_status:"verified",archived_at:null,kyc_valid_until:"2027-01-01"};
  assert.equal(currentKyc(company,"2027-01-02"),"expired");
  assert.equal(currentKyc({...company,archived_at:"now"}),"unknown");
  assert.equal(currentKyc({...company,kyc_valid_until:null}),"verified");
});
