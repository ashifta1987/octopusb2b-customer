import {getViewer} from "@/lib/viewer";
import {ownedLinks,parseItems,rank,storefront} from "@/lib/juniper";

const windows=new Map<string,{until:number;count:number}>();
function limit(id:string){
 const now=Date.now();
 for(const [key,value] of windows)if(value.until<=now)windows.delete(key);
 const slot=windows.get(id)??{until:now+60000,count:0};
 windows.set(id,slot);
 return ++slot.count<=15;
}
const respond=(body:object,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function POST(req:Request){
 if(req.headers.get("origin")!==new URL(req.url).origin||
    req.headers.get("content-type")?.split(";")[0]!=="application/json")return respond({},403);
 if(Number(req.headers.get("content-length"))>100000)return respond({},413);
 try{
   const raw=await req.text();
   if(raw.length>100000)return respond({},413);
   const {site,query,draft}=JSON.parse(raw);
   if(typeof query!=="string"||query.length>200||typeof site!=="string"||
      (site?draft!==undefined:!Array.isArray(draft)||draft.length>500||!query.trim()))return respond({},400);
   const {supabase,user,orgIds}=await getViewer();
   if(!user||orgIds.length!==1)return respond({},403);
   const db=supabase as unknown as {rpc:(fn:string,args:object)=>Promise<{error:unknown;data:unknown}>};
   const access=await db.rpc("ds_site_manage",{op:"list"});
   if(access.error||!Array.isArray(access.data))return respond({},403);
   const source=ownedLinks(access.data).find(s=>s.id===site);
   if(site&&!source)return respond({},404);
   if(query.trim()&&!limit(user.id))return respond({},429);
   const items=source?await storefront(source):parseItems(draft,false);
   if(!source&&items.length!==draft.length)return respond({},400);
   const token=process.env.AI_GATEWAY_API_KEY||
     (process.env.VERCEL==="1"?req.headers.get("x-vercel-oidc-token"):null)||process.env.VERCEL_OIDC_TOKEN;
   const result=query.trim()?await rank(query.trim(),items,token):null;
   return respond({site,items:source?items:undefined,result});
 }catch{return respond({},503)}
}
