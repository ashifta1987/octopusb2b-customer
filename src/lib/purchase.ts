import type {getViewer} from "@/lib/viewer";
type Check={direct:boolean;role:string;pending:string|null;stamp:string;total:number;vat:number;rate:number;currency:string;terms:string};
type Queue={role:string;members:{id:string;name:string;currency:string|null;cents:number|null}[];items:{id:string;quote_id:string;code:string;person:string;created_at:string;pending:boolean;status:string;note:string|null;order_code:string|null;currency:string;amount:number}[]};
type Responses={check:Check;queue:Queue;order:{order_code:string};request:{ok:true};limit:{ok:true};decline:{ok:true}};
export function purchase<K extends keyof Responses>(db:Awaited<ReturnType<typeof getViewer>>["supabase"],action:K,input:Record<string,unknown>){
 const call=db.rpc.bind(db) as unknown as (name:"customer_purchase",args:{p_action:K;p_input:Record<string,unknown>})=>PromiseLike<{data:Responses[K]|null;error:unknown}>;
 return call("customer_purchase",{p_action:action,p_input:input});
}