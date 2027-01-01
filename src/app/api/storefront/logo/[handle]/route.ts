import {publicDesign} from "@/lib/site-feed";
import {uuidPattern} from "@/lib/mcp-brief";
export async function GET(_:Request,ctx:{params:Promise<{handle:string}>}){
 const {handle}=await ctx.params;
 if(uuidPattern.test(handle)){
   try{
     const t=await publicDesign(handle);
     if(t?.logo)return new Response(Buffer.from(t.logo.split(",")[1],"base64"),{headers:{
       "Content-Type":"image/png","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox"
     }});
   }catch{return new Response(null,{status:503})}
 }
 return new Response(null,{status:404});
}
