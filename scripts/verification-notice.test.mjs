import assert from "node:assert/strict";
import { verificationNotice as notice } from "../src/components/shell/verification-notice.ts";
for (const owner of [true,false]) {
  assert.equal(notice("verified", owner), null);
  for (const state of ["submitted","in_review"]) assert.equal(notice(state,owner)?.link,"View status");
  for (const state of ["rejected","more_info"]) assert.equal(notice(state,owner)?.link,owner ? "Review feedback" : "View status");
  assert.equal(notice("not_started",owner)?.link,owner ? "Start verification" : "View status");
  assert.equal(notice("unknown",owner)?.link,"Check status");
  const selector = notice("multiple",owner);
  assert.equal(selector?.href,"/verification");
  assert.equal(selector?.link,"Choose company");
  assert.equal(notice("setup",owner)?.href,"/settings#company");
}
