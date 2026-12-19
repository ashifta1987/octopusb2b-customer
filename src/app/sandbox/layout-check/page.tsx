import {notFound} from "next/navigation";
import {getViewer} from "@/lib/viewer";

// Only existing sandbox owners may view the same-origin responsive test frame.
export default async function LayoutCheck({searchParams}:{searchParams:Promise<Record<string,string>>}) {
  const {supabase,user,orgIds}=await getViewer();
  if(!user || orgIds.length!==1) notFound();
  const access = await (supabase as unknown as {rpc(name:string,args:object):Promise<{data:unknown}>})
    .rpc("sample_sandbox_access",{p_ref:null});
  if(access.data!==true) notFound();
  const {width}=await searchParams;
  const size=width==="320"?320:width==="430"?430:390;
  return <main className="p-2">
    <nav className="flex gap-5 p-2">
      <a target="customer-test" href="/rfq">Request a quote</a>
      <a target="customer-test" href="/dropship-catalogue">Sample checkout</a>
      {[320,390,430].map(w=><a key={w} href={"?width="+w}>{w} px</a>)}
    </nav>
    <iframe name="customer-test" title="Mobile customer app" src="/rfq" width={size} height="844" style={{border:0}}/>
  </main>
}
