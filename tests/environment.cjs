const {readFileSync}=require("node:fs");
const {runInNewContext}=require("node:vm");
const {transpileModule,ModuleKind}=require("typescript");
const assert=require("node:assert/strict");
const code=transpileModule(readFileSync("next.config.ts","utf8"),{compilerOptions:{module:ModuleKind.CommonJS}}).outputText;
const prod="https://qrawnqpxvtjmgncxmffu.supabase.co";
const stage="https://ydbxqrizjxpduqbgnwxg.supabase.co";
function check(target,url,key="dummy"){
  runInNewContext(code,{exports:{}, process:{env:{VERCEL_ENV:target,NODE_ENV:"development",NEXT_PUBLIC_SUPABASE_URL:url,NEXT_PUBLIC_SUPABASE_ANON_KEY:key}}});
}
check("production",prod);
check("preview",stage);
check("development",stage);
check(undefined,"http://localhost:54321");
for(const args of [["production",stage],["preview",prod],["development",prod],[undefined,prod],["preview",stage,""],["preview",undefined],["preview",stage+".example.org"]]){
  assert.throws(()=>check(...args),/Customer portal blocked/);
}
console.log("11 environment checks passed");
