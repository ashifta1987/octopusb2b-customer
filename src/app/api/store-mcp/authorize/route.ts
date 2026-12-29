import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { callback, issuer, validOAuth } from "@/lib/store-mcp";
import { consent, live } from "@/lib/store-mcp-server";

const key="__Host-store-catalogue-v2";
const headers={
  "Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY",
  "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
};
function page(title:string, body:string,status=200){
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>OctopusB2B · ChatGPT</title><style>body{font:17px/1.55 system-ui;background:#eff3f8;color:#142c40;margin:7vh auto;max-width:32rem;padding:16px}
  main{padding:2rem;border-radius:18px;background:white}h1{font-size:1.55rem}button,a{font:inherit;display:inline-block;border:0;background:#10374a;color:white;padding:12px 16px;border-radius:8px;cursor:pointer;margin:6px 4px 0 0}
  button+button{background:#edf3f8;color:#142c40}</style><main><strong>OctopusB2B · My Products</strong><h1>${title}</h1>${body}</main></html>`,
    // no-referrer on the form itself makes the browser send Origin: null.
    // Send only the origin on the POST. Keep the callback redirect no-referrer.
    {status,headers:{...headers,"Referrer-Policy":"strict-origin","Content-Type":"text/html; charset=utf-8"}});
}
const invalid=(stage:"request"|"origin"|"form"|"binding"="request")=>{
  console.warn("store-mcp consent rejected",stage);
  return page("Connection request expired","Start again in ChatGPT.",400);
};
const digest=(url:string,nonce:string)=>createHash("sha256").update(url+"\n"+nonce).digest("hex");
export async function GET(req:Request){
  if(!live(req))return new Response(null,{status:404});
  const url=new URL(req.url), manage=!url.search;
  if(!manage && (!validOAuth(url.searchParams)||req.url.length>8192))return invalid();
  const view=await consent("review_catalogue");
  if(!view&&!manage){
    const next=encodeURIComponent(url.pathname+url.search);
    return page("Sign in to your merchant account",`This pilot requires the eligible store owner. Check your account and selected UK products before continuing.<br><a href="/sign-in?from=website&amp;next=${next}">Sign in</a>`,403);
  }
  const nonce=randomBytes(32).toString("hex");
  (await cookies()).set(key,digest(req.url,nonce),{httpOnly:true,sameSite:"strict",secure:true,path:"/",maxAge:300});
  const form=`<form method="post"><input type="hidden" name="nonce" value="${nonce}">`;
  if(manage)return page("Manage ChatGPT access",`Disconnect all live Store Builder links authorized by your signed-in account. Saved products and drafts stay unchanged.${form}<button name="action" value="revoke">Disconnect live links</button></form>`);
  return page("Allow ChatGPT to read your selected UK products?",`<p>BUYER-1123 · My Products · UK retail prices</p>
    <p>For one hour, ChatGPT can read your merchant code, the SKU, title, category, photo, description, UK retail price and available stock of each eligible variant saved in My Products with a UK price at approval. Removing a selection stops access. Newly added products require a new connection. For the dish soap dispenser when selected in your store draft, it can propose a design, banner, starter pages and a pricing rule in a private Store Agent preview. Costs and margin calculations stay in your signed-in account.</p>
    <p>No orders, payments, publishing or editing. Sign out or disconnect from My Products to stop access.</p>
    ${form}<button name="action" value="approve">Allow read-only access</button><button name="action" value="deny">Cancel</button></form>`);
}
export async function POST(req:Request){
  if(!live(req)||req.headers.get("origin")!==issuer)return invalid("origin");
  if(req.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded")return invalid("form");
  const jar=await cookies();
  const form=new URLSearchParams(await req.text());
  const nonce=form.get("nonce")??"";
  if(!/^[a-f0-9]{64}$/.test(nonce)||jar.get(key)?.value!==digest(req.url,nonce))return invalid("binding");
  jar.set(key,"",{path:"/",secure:true,httpOnly:true,maxAge:0});
  const action=form.get("action"), url=new URL(req.url), p=url.searchParams;
  if(!url.search && action==="revoke")return (await consent("revoke"))?.revoked
    ?page("Live links disconnected","Sign in through ChatGPT to reconnect."):page("Sign in required","Open your account and try again.",403);
  if(!validOAuth(p)||!["approve","deny"].includes(action??""))return invalid();
  const target=new URL(callback);
  target.searchParams.set("iss",issuer);
  target.searchParams.set("state",p.get("state")!);
  if(action==="deny")target.searchParams.set("error","access_denied");
  else {
    const grant=await consent("approve",p.get("code_challenge")!);
    if(!grant?.code)return page("Access unavailable","Check your selected product and store permissions, or disconnect old links and try again.",403);
    target.searchParams.set("code",grant.code);
  }
  return new Response(null,{status:303,headers:{...headers,Location:target.href}});
}
