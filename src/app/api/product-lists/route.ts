import { getViewer } from "@/lib/viewer";
import { productLists } from "@/lib/product-lists";

const respond=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export async function POST(request:Request){
  if(request.headers.get("origin")!==new URL(request.url).origin || request.headers.get("content-type")!=="application/json")return respond({},403);
  const raw=await request.text();
  if(raw.length>6000)return respond({},413);
  let body;
  try{body=JSON.parse(raw)}catch{return respond({},400)}
  if(!body||!["view","add","remove","clear","read","merge"].includes(body.op))return respond({},400);
  const {user,orgIds,supabase}=await getViewer();
  if(!user||body.scope!==user.id+"."+[...orgIds].sort().join("."))return respond({},403);
  const {data,full}=await productLists(supabase,{p_op:body.op,p_key:body.id||null,
    ...(body.op==="merge"?{p_saved:body.saved,p_recent:body.recent}:{})});
  return data?respond(data):respond({full},full?409:503);
}
