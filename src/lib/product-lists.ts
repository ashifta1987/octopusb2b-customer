import "server-only";
type Snapshot={saved:string[];recent:string[];revision:number};
export async function productLists(client:{rpc:unknown},args:Record<string,unknown>={}){
  const {data,error}=await (client as {rpc:(name:string,params:object)=>Promise<{data:Snapshot|null;error:{message:string}|null}>})
    .rpc("customer_lists_v1",args);
  if(error||!data)return {data:null,full:error?.message.includes("WISHLIST_FULL")??false};
  return {data,full:false};
}
