import type {getViewer} from "@/lib/viewer";
import type {Json} from "@/lib/database.types";
type Client=Awaited<ReturnType<typeof getViewer>>["supabase"];
function call(db:Client,name:string,args:Record<string,string>){
 const invoke=db.rpc.bind(db) as unknown as (fn:string,p:Record<string,string>)=>PromiseLike<{data:Json|null;error:{message:string}|null}>;
 return invoke(name,args);
}
export function snapshot(db:Client){return call(db,"customer_channel_snapshot",{});}
export function retryPush(db:Client,job:string,connection:string,key:string){
 return call(db,"customer_channel_retry",{job,connection_id:connection,request_key:key});
}