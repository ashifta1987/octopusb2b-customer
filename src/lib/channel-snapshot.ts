import type {getViewer} from "@/lib/viewer";
import type {Json} from "@/lib/database.types";
type Client=Awaited<ReturnType<typeof getViewer>>["supabase"];
function call(db:Client,name:string,args:Record<string,string>){
 const invoke=db.rpc.bind(db) as unknown as (fn:string,p:Record<string,string>)=>PromiseLike<{data:Json|null;error:{message:string;code?:string}|null}>;
 return invoke(name,args);
}
function record(value: Json | null): value is { [key: string]: Json | undefined } {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export async function snapshot(db: Client) {
  const result = await call(db, "customer_channel_snapshot", {});
  // Only support an older schema. Never bypass an authorization error.
  if (result.error?.code !== "PGRST202") return result;
  const [channels, pushed] = await Promise.all([
    call(db, "ds_channels_page", {}), call(db, "ds_pushed_list", {}),
  ]);
  if (channels.error || pushed.error || !record(channels.data) ||
      !record(pushed.data) || !Array.isArray(pushed.data.failed)) return result;
  const seen = new Set<string>();
  const issues = pushed.data.failed.filter(record).filter(job => {
    if (typeof job.product_id !== "string" || seen.has(job.product_id)) return false;
    seen.add(job.product_id);
    return true;
  }).map(job => ({
    id: job.id, product_id: job.product_id, model_no: job.model_no,
    title: job.title, error_code: job.error_code, status: job.status, retryable: false,
  }));
  const data: Json = { ...channels.data, setup: false, products: false, activity: {}, issues, limited: true };
  return { data, error: null };
}
export function retryPush(db:Client,job:string,connection:string,key:string){
 return call(db,"customer_channel_retry",{job,connection_id:connection,request_key:key});
}