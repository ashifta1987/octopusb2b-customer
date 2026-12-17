import {test} from 'node:test';
import assert from 'node:assert/strict';
import {storeAddress,approvalUrl,wooReady} from '../src/lib/woo-start.ts';
test("Woo approval uses only the approved HQ callback and customer return address",()=>{
 const state="f".repeat(64),u=new URL(approvalUrl("shop.example.com/site/",state));
 assert.equal(u.origin+u.pathname,"https://shop.example.com/site/wc-auth/v1/authorize");
 assert.equal(u.searchParams.get("scope"),"read_write");
 assert.equal(u.searchParams.get("user_id"),state);
 assert.equal(u.searchParams.get("return_url"),"https://app.octopusb2b.com/integrations?connect=woocommerce");
 assert.equal(u.searchParams.get("callback_url"),"https://hq.octopusb2b.com/api/webhooks/connect/woocommerce");
 assert.equal(approvalUrl("shop.example.com","no"),null)
});
test("reject local, insecure, ambiguous and admin addresses",()=>{
 for(const s of ["http://shop.example.com","127.0.0.1","https://username@store.com","127.1","foo.local","[::1]","foo.com/wp-admin","https://shop.example.com/?code=x","x.com:81","a.b/%2f"])assert.equal(storeAddress(s),null,s)
});
test("setup fails closed without verified HQ readiness",async()=>{
 const env=process.env.VERCEL_ENV;
 try{process.env.VERCEL_ENV="production";
 for(const body of [{},{approval:true},{approval:false,platform:"woocommerce"}])assert.equal(await wooReady(async()=>Response.json(body)),false);
 assert.equal(await wooReady(async()=>{throw Error()}),false);
 assert.equal(await wooReady(async()=>Response.json({approval:true,platform:"woocommerce"})),true);
 process.env.VERCEL_ENV="preview";
 assert.equal(await wooReady(async()=>Response.json({approval:true,platform:"woocommerce"})),false)
 }finally{if(!env)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=env}
});
