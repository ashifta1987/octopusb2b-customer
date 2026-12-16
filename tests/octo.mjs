import { requestForOcto } from "../src/app/octo/bridge.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const prod = "https://qrawnqpxvtjmgncxmffu.supabase.co";
const stage = "https://ydbxqrizjxpduqbgnwxg.supabase.co";
const sample = {
  access_token: "sample",
  refresh_token: "private",
  expires_at: 12345,
};
const req = requestForOcto("production", prod, sample, null, "hello", "hq.octopusb2b.com");
assert.equal(req.url, "https://hq.octopusb2b.com/api/assistant/reply");
assert.equal(req.redirect, "error");
assert.equal(req.cache, "no-store");
assert.equal((await req.json()).page, "/octo");
const cookie = req.headers.get("cookie");
assert.match(cookie, /^sb-qrawnqpxvtjmgncxmffu-auth-token=base64-/);
assert.deepEqual(
  JSON.parse(Buffer.from(cookie.split("base64-")[1], "base64url")),
  { ...sample, refresh_token: "" },
);
assert.throws(() => requestForOcto("preview", prod, sample, null, "hello", "octopus-b2b-git-phase1-closure-verification-sanford1.vercel.app"));
assert.throws(() => requestForOcto("production", stage, sample, null, "hello", "hq.octopusb2b.com"));
assert.match(
  requestForOcto("preview", stage, sample, null, "hello", "octopus-b2b-git-phase1-closure-verification-sanford1.vercel.app").url,
  /closure-verification-sanford1\.vercel\.app/,
);
for (const file of ["page.tsx", "Chat.tsx"])
  assert.doesNotMatch(
    readFileSync("src/app/octo/" + file, "utf8"),
    /hostoctopus|account\/assistant|_blank/,
  );
