import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {guestWebsite, guestHome} from '../src/lib/guest-website.ts';
import {destination} from '../src/lib/account-security.ts';

// Match the app's extensionless TypeScript imports when running directly in Node.
const source=readFileSync(new URL('../src/app/sign-in/entry.ts',import.meta.url),'utf8')
 .replace(/from "(.+?)";/g,(_,path)=>'from "'+new URL('../src/app/sign-in/'+path+'.ts',import.meta.url).href+'";');
const {entryContext}=await import('data:text/javascript;base64,'+Buffer.from(ts.transpile(source,{
  module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,
})).toString('base64'));

for(const [path,label] of [['/dropship/store-builder','AI Store Builder'],['/integrations','Shopify']]){
 test(label+' keeps the destination through explicit website sign-in',()=>{
   const query=new URLSearchParams({from:'website',next:path});
   assert.equal(guestWebsite('/sign-in',query,'GET'),null);
   assert.equal(destination(query.get('next')),path);
   const entry=entryContext(path+'?secret=unused');
   assert.equal(entry.label,label);
   assert.equal(entry.back,guestHome);
   assert.doesNotMatch(JSON.stringify(entry),/secret|unused/);
   assert.equal(guestWebsite(path,new URLSearchParams(),'GET'),guestHome);
 });
}
test('untrusted sign-in destinations cannot impersonate the builder',()=>{
 for(const path of ['//evil.example/dropship/store-builder','https://example.org/integrations','/integrations/shopify/start','/dropship/store-builder/other',null]){
   assert.equal(entryContext(path),null);
 }
});
