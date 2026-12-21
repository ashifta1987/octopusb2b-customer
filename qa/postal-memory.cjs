const assert=require("node:assert/strict");
const fs=require("node:fs");
const ts=require("typescript");
const load=(name)=>{
 const source=fs.readFileSync("src/lib/"+name+".ts","utf8");
 const exports={};
 new Function("exports",ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(exports);
 return exports;
};
const m=load("postal-memory"), {destinations}=load("shipping-parcel");
const storage=new Map();
Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
assert.equal(new Set(destinations).size,249);
for(const country of destinations){
 const code=({CA:"K1A 0B1",IN:"680001",US:"00501"})[country]||"00123";
 m.rememberPostal("a",country,code);
 assert.equal(m.postalChoice("a",country,""),m.formatPostal(country,code));
 assert.deepEqual(m.recentPostal("b",country),[]);
}
for(const [country,input,expected] of [["CA","k1a0b1","K1A 0B1"],["GB","sw1a1aa","SW1A 1AA"],["IN","६८०००१","680001"],["JP","１０００００１","100-0001"],["US","005010123","00501-0123"],["BR","01310100","01310-100"],["NL","1234ab","1234 AB"],["SA","١٢٣٤٥","12345"]]){
 assert(m.matchPostal("",input).includes(country),country);
 assert.equal(m.postalChoice("",country,input),expected);
}
assert.equal(m.matchPostal("","12345")[0],"US");
assert.equal(m.postalChoice("a","CA","k1a"),"K1A 0B1");
for(let i=0;i<10;i++)m.rememberPostal("a","US","0050"+i);
assert.equal(m.recentPostal("a","US").length,8);
m.rememberPostal("a","CA","12345");
assert.equal(m.recentPostal("a","CA")[0],"K1A 0B1");
m.rememberPostal("a","CA","");
assert.equal(m.recentPostal("a","CA").length,0);
assert.equal(m.postalChoice("a","US",""),"00509");
const {scopedPostcode}=load("destination-memory");
assert.equal(scopedPostcode("a|US|00501","a","US"),"00501");
assert.equal(scopedPostcode("a|US|00501","b","US"),"");
assert.equal(scopedPostcode("a|US|00501","a","CA"),"");
delete globalThis.localStorage;
assert.deepEqual(m.recentPostal("a","US"),[]);
console.log("249 destination memory checks and postal formatting passed");
