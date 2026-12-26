import { scope, validOAuth } from "@/lib/store-mcp";
import { live, anonymous, json } from "@/lib/store-mcp-server";
export async function POST(req:Request){
  if(!live(req))return new Response(null,{status:404});
  if(req.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded")return json({error:"invalid_request"},400);
  const raw=await req.text();
  const p=new URLSearchParams(raw);
  if(raw.length>8192||!validOAuth(p,true))return json({error:"invalid_grant"},400);
  const {data,error}=await anonymous().rpc("store_mcp_exchange",{p_code:p.get("code"),p_verifier:p.get("code_verifier")});
  if(error||!data)return json({error:"invalid_grant"},400);
  return json({access_token:data,token_type:"Bearer",scope,expires_in:3600});
}
