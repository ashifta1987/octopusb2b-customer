import { live, anonymous, json } from "@/lib/store-mcp-server";
import { origin, metadata, scope, respond } from "@/lib/site-assistant";

async function request(req:Request){
 if(!live(req))return new Response(null,{status:404});
 const from=req.headers.get("origin");
 if(from&&![origin,"https://chatgpt.com","https://claude.ai"].includes(from))return json({},403);
 const deny=()=>json({error:"unauthorized"},401,{"WWW-Authenticate":`Bearer resource_metadata="${metadata}", scope="${scope}"`});
 const bearer=/^Bearer ([a-f0-9]{64})$/i.exec(req.headers.get("authorization")??"")?.[1];
 if(!bearer)return deny();
 const db=anonymous();
 const call=async(op:string,payload:object)=>{
   const {data,error}=await db.rpc("ds_site_assist",{bearer,op,payload});
   if(error)throw Error("Unavailable");
   return data;
 };
 try{
   if(!(await call("whoami",{})))return deny();
   if(req.method!=="POST")return new Response(null,{status:405,headers:{Allow:"POST"}});
   if(req.headers.get("content-type")?.split(";")[0]!=="application/json")return json({},415);
   const raw=await req.text();
   if(raw.length>16384)return json({},413);
   let msg:unknown;
   try{msg=JSON.parse(raw)}catch{return json({jsonrpc:"2.0",id:null,error:{code:-32700,message:"Parse error"}},400)}
   const result=await respond(msg,call);
   return result?json(result):new Response(null,{status:202});
 }catch{return json({error:"temporarily_unavailable"},503)}
}
export {request as GET,request as POST};
