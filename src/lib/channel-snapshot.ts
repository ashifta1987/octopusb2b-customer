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
// The retry RPC reuses the failed batch's publication status, even when
// the listing editor now defaults to a different status.
export function retryTarget(issue: Json | undefined) {
  if (!issue || !record(issue) || issue.retryable !== true ||
      issue.kind !== "push" || issue.status !== "failed" ||
      typeof issue.id !== "string" || !issue.id ||
      typeof issue.connection !== "string" || !issue.connection ||
      typeof issue.shop !== "string" || !issue.shop ||
      (issue.publish_as !== "ACTIVE" && issue.publish_as !== "DRAFT")) return null;
  return { job: issue.id, connection: issue.connection, shop: issue.shop, status: issue.publish_as };
}

type RetryTarget = NonNullable<ReturnType<typeof retryTarget>>;

export async function retryPush(db: Client, reviewed: RetryTarget, key: string, form: FormData) {
  const confirmations = form.getAll("confirm");
  if (confirmations.length !== 1 || confirmations[0] !== reviewed.status) return null;
  const { data, error } = await snapshot(db);
  if (error || !record(data) || !Array.isArray(data.issues)) return null;
  const current = retryTarget(data.issues.find(j => record(j) && j.id === reviewed.job));
  if (!current || current.connection !== reviewed.connection || current.shop !== reviewed.shop ||
      current.status !== reviewed.status) return null;
  return call(db, "customer_channel_retry", {
    job: current.job, connection_id: current.connection, request_key: key,
  });
}
