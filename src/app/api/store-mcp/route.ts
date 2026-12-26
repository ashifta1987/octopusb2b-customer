import { issuer, metadata, reply, scope } from "@/lib/store-mcp";
import { live, anonymous, json } from "@/lib/store-mcp-server";

async function respond(req:Request){
  if(!live(req))return new Response(null,{status:404});
  const origin=req.headers.get("origin");
  if(origin && origin!==issuer && origin!=="https://chatgpt.com")return json({error:"origin"},403);
  const deny=()=>json({error:"unauthorized"},401,{"WWW-Authenticate":`Bearer resource_metadata="${metadata}", scope="${scope}"`});
  const token=/^Bearer ([a-f0-9]{64})$/i.exec(req.headers.get("authorization")??"")?.[1];
  if(!token)return deny();
  const {data,error}=await anonymous().rpc("store_mcp_read",{p_token:token});
  if(error)return json({error:"temporarily_unavailable"},503);
  if(!data)return deny();
  if(req.method!=="POST")return new Response(null,{status:405,headers:{Allow:"POST"}});
  if(req.headers.get("content-type")?.split(";")[0]!=="application/json")return json({error:"invalid_request"},415);
  const raw=await req.text();
  if(raw.length>16384)return json({error:"invalid_request"},413);
  let body:unknown;
  try{body=JSON.parse(raw);}catch{return json({jsonrpc:"2.0",id:null,error:{code:-32700,message:"Parse error"}},400);}
  const message=reply(body,data);
  // Only fixed operation names. Never log credentials, product data or arguments.
  const op=body as {method?:unknown;params?:{name?:unknown}} | null;
  if(op?.method==="tools/list") console.info("store-mcp discovery");
  if(op?.method==="tools/call" && typeof op.params?.name==="string" && ["whoami","search_products","get_product","preview_store"].includes(op.params.name)){
    console.info("store-mcp call",op.params.name, message && "result" in message &&
      message.result && typeof message.result==="object" && "structuredContent" in message.result ? "ok" : "rejected");
  }
  return message?json(message):new Response(null,{status:202});
}
export {respond as GET, respond as POST};
