import type {createClient} from "@/lib/supabase/server";
export type Invite={id:string;company:string;access:string;expires_at:string};
export type Team={owner:boolean;members:{id:string;name:string;email:string|null;role:string;direct:boolean}[];invitations:{id:string;email:string;access:string;expires_at:string}[]};
export type Scan={when:string;title:string};
export type Statement={opening:string;closing:string;currency:string;month:string;lines:{date:string;entry:string;debit:string;credit:string}[]};
type Change={ok:true};
type ResponseMap={commitments:{reference:string|null;on_hold_cents:number;pending_transfers_cents:number};wallets:{name:string;currencies:string[]};profile:Change;team:Team;invite:Change;cancel:Change;remove:Change;role:Change;invitations:Invite[];accept:Change;decline:Change;tracking:Scan[];statement:Statement};
export function workspace<K extends keyof ResponseMap>(db:Awaited<ReturnType<typeof createClient>>,action:K,input:Record<string,string>={}){
 const call=db.rpc.bind(db) as unknown as (fn:string,args:{p_action:K;p_input:Record<string,string>})=>PromiseLike<{data:ResponseMap[K]|null;error:{message:string}|null}>;
 return call("customer_workspace",{p_action:action,p_input:input});
}
