import { getViewer } from "@/lib/viewer";

export async function GET(_request: Request,{params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  const {user,supabase}=await getViewer();
  const unavailable=()=>new Response("File unavailable",{status:404,headers:{"Cache-Control":"private, no-store"}});
  if (!user || !/^[a-f0-9-]{36}$/i.test(id)) return unavailable();
  const {data,error}=await (supabase as unknown as {
    rpc(name:string,args:object):Promise<{data:{name:string;content:string}|null;error:unknown}>
  }).rpc("customer_rfq_download",{p_file:id});
  if(error || !data?.content) return unavailable();
  return new Response(new Uint8Array(Buffer.from(data.content,"base64")),{headers:{
    "Content-Type":"application/octet-stream",
    "X-Content-Type-Options":"nosniff",
    "Content-Disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(data.name).replace(/'/g,"%27"),
    "Content-Security-Policy":"default-src 'none'; sandbox",
    "Cache-Control":"private, no-store",
  }});
}
