import {createHash,randomBytes} from "node:crypto";
import {cookies} from "next/headers";
import {live} from "@/lib/store-mcp-server";
import {createClient} from "@/lib/supabase/server";
import {identify,resource,origin} from "@/lib/site-assistant";

const key="__Host-site-consent";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Frame-Options":"DENY",
 "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"};
function page(title:string,body:string,status=200){
 return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>My Stores · OctopusB2B</title><style>body{margin:6vh auto;max-width:30rem;padding:16px;color:#152f4b;background:#f1f5f9;font:16px/1.5 system-ui}
 main{padding:24px;border-radius:18px;background:white}h1{font-size:1.55rem}button,a,select{font:inherit;box-sizing:border-box;display:inline-block;max-width:100%;padding:12px;border-radius:10px}
 button,a{background:#14366b;color:white;border:0;margin:12px 8px 0 0;cursor:pointer}button+button{color:#14366b;background:#eff5fc}select{width:100%}</style>
 <main><strong>OctopusB2B · My Stores</strong><h1>${title}</h1>${body}</main></html>`,
 {status,headers:{...headers,"Referrer-Policy":"strict-origin","Content-Type":"text/html; charset=utf-8"}});
}
const invalid=()=>page("Connection unavailable","Restart the connection from your AI app.",400);
const escape=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const digest=(url:string,nonce:string,uid:string)=>createHash("sha256").update(JSON.stringify([url,nonce,uid])).digest("hex");
type Site={id:string;name:string;country:string};
async function session(){
 const db=await createClient();
 const {data:{user}}=await db.auth.getUser();
 const rpc=db.rpc.bind(db) as unknown as (op:string,p:object)=>Promise<{data:unknown;error:unknown}>;
 return {user,rpc};
}
export async function GET(req:Request){
 if(!live(req))return new Response(null,{status:404});
 const url=new URL(req.url),client=identify(url.searchParams);
 if(!client||req.url.length>8192)return invalid();
 const {user,rpc}=await session();
 if(!user)return page("Sign in to connect",`Sign in as the website owner.<br><a href="/sign-in?from=website&amp;next=${encodeURIComponent(url.pathname+url.search)}">Sign in</a>`,403);
 const {data,error}=await rpc("ds_site_manage",{op:"list"});
 if(error||!Array.isArray(data)||!data.length)return page("No independent website available",'Open My Stores as the owner and connect a website first.<br><a href="/dropship">My Stores</a>',403);
 const nonce=randomBytes(32).toString("hex");
 (await cookies()).set(key,digest(req.url,nonce,user.id),{httpOnly:true,sameSite:"strict",secure:true,path:"/",maxAge:300});
 const options=(data as Site[]).map(s=>`<option value="${escape(s.id)}">${escape(s.name)} · ${escape(s.country)} · ${s.id.slice(0,8)}</option>`).join("");
 return page(`Connect ${client.name}?`,`<p>For one hour, ${client.name} can read eligible My Products for one website, including hidden listings, descriptions, photos and USD retail prices. It can propose listing and price changes.</p>
 <p>Only you can approve each change in My Stores. Orders, checkout, website keys and your hosted store stay private.</p>
 <form method="post"><input type="hidden" name="nonce" value="${nonce}"><label>Independent website<select name="site" required><option value="">Choose a website</option>${options}</select></label>
 <button name="action" value="allow">Allow for one hour</button><button name="action" value="deny" formnovalidate>Cancel</button></form>`);
}
export async function POST(req:Request){
 if(!live(req)||req.headers.get("origin")!==origin||req.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded")return invalid();
 const p=new URL(req.url).searchParams,client=identify(p);
 const form=new URLSearchParams(await req.text()),nonce=form.get("nonce")||"",action=form.get("action");
 if(!client||!action||!["deny","allow"].includes(action)||!(/^[a-f0-9]{64}$/).test(nonce))return invalid();
 const {user,rpc}=await session(), jar=await cookies();
 if(!user||jar.get(key)?.value!==digest(req.url,nonce,user.id))return invalid();
 jar.set(key,"",{secure:true,path:"/",httpOnly:true,maxAge:0});
 const dest=new URL(client.callback);
 dest.searchParams.set("iss",resource);
 dest.searchParams.set("state",p.get("state")!);
 if(action==="deny")dest.searchParams.set("error","access_denied");
 else{
   const {data,error}=await rpc("ds_site_owner",{op:"authorize",target:form.get("site"),payload:{client:client.name,challenge:p.get("code_challenge")}});
   const code=(data as {code?:string}|null)?.code;
   if(error||!code)return page("Permission required","Check your website, owner access, verification and active connections.",403);
   dest.searchParams.set("code",code);
 }
 return new Response(null,{status:303,headers:{...headers,Location:dest.href}});
}
