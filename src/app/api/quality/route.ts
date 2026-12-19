import {createClient} from "@/lib/supabase/server";
import {names,type Metric,type Point} from "@/lib/quality";
export async function POST(request:Request){
  const reply=(status:number)=>new Response(null,{status,headers:{"Cache-Control":"private, no-store"}});
  if(request.headers.get("origin")!==new URL(request.url).origin||request.headers.get("content-type")!=="application/json")return reply(403);
  const raw=await request.text();
  if(raw.length>6500)return reply(413);
  try{
    const {session,device,browser,points}=JSON.parse(raw);
    if(!Array.isArray(points)||!points.length||points.length>40||!points.every((p:Point)=>names.includes(p.metric as Metric)&&Number.isFinite(p.value)))return reply(400);
    const db=await createClient();
    const {data:{user}}=await db.auth.getUser();
    if(!user)return reply(401);
    const {error}=await (db as unknown as {rpc:(n:string,a:object)=>Promise<{error:unknown}>}).rpc("portal_quality_report",{p_session:session,p_device:device,p_browser:browser,p_points:points.map(({metric,value})=>({metric,value}))});
    return reply(error?400:204);
  }catch{return reply(400)}
}
