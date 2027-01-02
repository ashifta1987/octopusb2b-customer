import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {guestWebsite, guestHome, connectedSiteReturn} from '../src/lib/guest-website.ts';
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

test('saved websites return through sign-in with only validated selection fields',()=>{
 const path='/dropship/connected-sites';
 const site='11111111-1111-4111-8111-111111111111';
 const review='22222222-2222-4222-8222-222222222222';
 const params=new URLSearchParams({site,review,next:'//example.org',token:'discard'});
 for(const method of ['GET','HEAD']){
   const next=connectedSiteReturn(path,params,method);
   assert.equal(next,path+'?site='+site+'&review='+review);
   const login=new URLSearchParams({from:'website',next});
   assert.equal(guestWebsite('/sign-in',login,'GET'),null);
   assert.equal(destination(new URLSearchParams(login.toString()).get('next')),next);
 }
 assert.equal(connectedSiteReturn(path,new URLSearchParams({site,review:'invalid'}),'GET'),path+'?site='+site);
 assert.equal(connectedSiteReturn(path,new URLSearchParams({site:'//example.org',review}),'GET'),path);
 assert.equal(connectedSiteReturn(path,new URLSearchParams(),'GET'),path);
 assert.equal(connectedSiteReturn(path,params,'POST'),null);
 assert.equal(connectedSiteReturn(path+'/build',params,'GET'),null);
});
