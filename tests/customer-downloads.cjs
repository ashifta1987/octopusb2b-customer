const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
function load(path,imports={}){
 const out={};
 const code=ts.transpileModule(readFileSync("src/"+path+".ts","utf8"),{
   compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
 }).outputText;
 new Function("exports","require",code)(out,key=>{
   assert.ok(key in imports,key);
   return imports[key];
 });
 return out;
}
test("download checks membership, attached file and format, sends private attachment bytes",async()=>{
 let doc=null;
 let bytes="%PDF-1.7\n%%EOF";
 let reads=0;
 const supabase={storage:{from(bucket){
   assert.equal(bucket,"documents");
   return {download:async path=>{
     ++reads;
     assert.equal(path,"company/invoice.pdf");
     return {data:new Blob([bytes]),error:null};
   }};
 }}};
 const route=load("app/documents/[id]/file/route",{
   "@/lib/issued-documents":{getDocument:async()=>doc?{doc,supabase}:null}
 });
 const get=()=>route.GET(null,{params:Promise.resolve({id:"id"})});
 assert.equal((await get()).status,404);
 for(const pdf_path of [null,"../secret.pdf","/outside/a.pdf","x\\y"]){
   doc={number:"INV",pdf_path};
   assert.equal((await get()).status,404);
 }
 assert.equal(reads,0);
 doc={number:"INV/1",pdf_path:"company/invoice.pdf"};
 const pdf=await get();
 assert.equal(pdf.status,200);
 assert.equal(pdf.headers.get("Cache-Control"),"private, no-store");
 assert.equal(pdf.headers.get("Content-Type"),"application/pdf");
 assert.equal(pdf.headers.get("Content-Disposition"),'attachment; filename="INV_1.pdf"');
 assert.equal(await pdf.text(),bytes);
 bytes="<html>not a PDF</html>";
 assert.equal((await get()).status,404);
 bytes=Uint8Array.from([137,80,78,71,13,10,26,10,0,0]);
 assert.equal((await get()).headers.get("Content-Type"),"image/png");
});
test("statement endpoint checks login, company, requested period and balance before serving a CSV",async()=>{
 let user=null;
 let reads=0;
 const data={currency:"USD",month:"2025-01",opening:"20",closing:"50",lines:[{entry:"5",date:"2025-01-03",credit:"30",debit:"0"}]};
 const route=load("app/wallet/statement/route",{
   "@/lib/viewer":{getViewer:async()=>({user,orgIds:["mine"]})},
   "@/lib/customer-workspace":{workspace:async()=>{reads++;return {data}}},
   "@/lib/statement":load("lib/statement")
 });
 const get=(org="mine",currency="USD")=>route.GET(new Request("https://example.invalid/wallet/statement?month=2025-01&org="+org+"&currency="+currency));
 assert.equal((await get()).status,401);
 user={};
 assert.equal((await get("other")).status,404);
 assert.equal((await get("mine","oops")).status,400);
 assert.equal(reads,0);
 assert.equal((await get("mine","CNY")).status,404);
 const csv=await get();
 assert.equal(csv.status,200);
 assert.match(await csv.text(),/Closing,USD,,,0\.50/);
 assert.equal(csv.headers.get("Cache-Control"),"private, no-store");
 data.closing="60";
 assert.equal((await get()).status,409);
});
