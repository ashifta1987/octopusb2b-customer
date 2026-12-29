import { live, anonymous, json } from "@/lib/store-mcp-server";
import { identify,scope } from "@/lib/site-assistant";
export async function POST(req:Request){
 if(!live(req))return new Response(null,{status:404});
 if(req.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded")return json({error:"invalid_request"},400);
 const raw=await req.text(), p=new URLSearchParams(raw), client=identify(p,true);
 if(raw.length>8192||!client)return json({error:"invalid_grant"},400);
 const {data,error}=await anonymous().rpc("ds_site_exchange",{code:p.get("code"),verifier:p.get("code_verifier"),app:client.name});
 if(error||!data)return json({error:"invalid_grant"},400);
 return json({access_token:data,token_type:"Bearer",scope,expires_in:3600});
}
