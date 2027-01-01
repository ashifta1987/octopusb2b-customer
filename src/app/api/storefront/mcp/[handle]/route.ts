import {feed,json,publicDesign} from "@/lib/site-feed";
import {reply} from "@/lib/site-tools";

// Only explicitly public catalogues. Never accept credentials on this route.
export async function POST(req:Request,ctx:{params:Promise<{handle:string}>}){
 const {handle}=await ctx.params;
 if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(handle))return json({},404);
 const origin=req.headers.get("origin");
 if(origin&&!["https://app.octopusb2b.com","https://chatgpt.com","https://claude.ai"].includes(origin))return json({},403);
 if(req.headers.has("authorization"))return json({},403);
 if(req.headers.get("content-type")?.split(";")[0]!=="application/json")return json({},415);
 const body=await req.text();
 if(body.length>16384)return json({},413);
 let msg:unknown;
 try{msg=JSON.parse(body)}catch{return json({jsonrpc:"2.0",id:null,error:{code:-32700,message:"Parse error"}},400)}
 try{
   const data=await feed({p_handle:handle});
   if(!data)return json({},404);
   const call=msg as {method?:string;params?:{name?:string}};
   if(call?.method==="tools/call"&&call.params?.name==="build_site_brief")data.design=await publicDesign(handle);
   const response=reply(msg,data,handle);
   return response?json(response):new Response(null,{status:202});
 }catch{return json({},503)}
}