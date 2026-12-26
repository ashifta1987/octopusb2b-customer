import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {createHash,randomBytes} from "node:crypto";
import {callback,issuer,validOAuth,authorization,client,resource,scope} from "../src/lib/store-mcp.ts";

test("consent keeps same-origin POSTs, binds the form, rejects replay and suppresses callback referrers", async()=>{
  const jar=new Map();
  const cookies=async()=>({get:key=>jar.get(key),set:(key,value,opts)=>jar.set(key,{value,opts})});
  const code="c".repeat(64);
  let approvals=0;
  const consent=async action=>{ if(action==="approve") approvals++; return {code}; };
  const source=readFileSync("src/app/api/store-mcp/authorize/route.ts","utf8")
    .replace(/^import .*$/gm,"").replace(/^export /gm,"");
  const {GET,POST}=Function("cookies","createHash","randomBytes","callback","issuer","validOAuth","live","consent",
    stripTypeScriptTypes(source)+"\nreturn {GET,POST};")(cookies,createHash,randomBytes,callback,issuer,validOAuth,()=>true,consent);
  const query=new URLSearchParams({response_type:"code",state:"sample",client_id:client,redirect_uri:callback,
    resource,scope,code_challenge_method:"S256",code_challenge:"a".repeat(43)});
  const url=authorization.authorization_endpoint+"?"+query;
  const page=await GET(new Request(url));
  assert.equal(page.headers.get("referrer-policy"),"strict-origin");
  const nonce=(await page.text()).match(/name="nonce" value="([0-9a-f]+)"/)[1];
  const submit=(origin=issuer,path=url)=>POST(new Request(path,{method:"POST",headers:{origin},
    body:new URLSearchParams({action:"approve",nonce})}));
  for(const origin of ["null","https://example.org"])assert.equal((await submit(origin)).status,400);
  assert.equal((await submit(issuer,url+"&different=1")).status,400);
  assert.equal(approvals,0);
  const response=await submit();
  assert.equal(response.status,303);
  assert.equal(response.headers.get("referrer-policy"),"no-referrer");
  const dest=new URL(response.headers.get("location"));
  assert.equal(dest.origin+dest.pathname,callback);
  assert.equal(dest.searchParams.get("state"),"sample");
  assert.equal(dest.searchParams.get("iss"),issuer);
  assert.equal(dest.searchParams.get("code"),code);
  assert.equal((await submit()).status,400);
  assert.equal(approvals,1);
});
