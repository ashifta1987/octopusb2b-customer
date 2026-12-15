import { getViewer } from "@/lib/viewer";

export async function POST(request:Request) {
  const {user,supabase}=await getViewer();
  if(!user) return Response.json({}, {status:401});
  const raw=await request.text();
  if(raw.length>800) return Response.json({}, {status:400});
  try {
    const db=supabase as unknown as {rpc:(name:"issue_shipping_trial")=>Promise<{data:string|null;error:unknown}>};
    const {data:ticket,error}=await db.rpc("issue_shipping_trial");
    if(error || !ticket) throw Error();
    if(ticket==="verification") return Response.json({}, {status:403});
    if(ticket==="limited") return Response.json({}, {status:429});
    const r=await fetch("https://hq.octopusb2b.com/api/v1/shipping-trial",{
      method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",redirect:"error",
      signal:AbortSignal.timeout(25000),body:JSON.stringify({ticket,parcel:JSON.parse(raw)})
    });
    if(!r.ok) return Response.json({}, {status:r.status===400?400:503});
    const {options}=await r.json();
    if(!Array.isArray(options)) throw Error();
    const services=options.map((o,i)=>{
      const economy=['OCT-ECO','THZXR'].includes(o.serviceCode);
      const priority=['OCT-PRI','BKDDTK'].includes(o.serviceCode);
      return {
        serviceCode:economy?'OCT-ECO':priority?'OCT-PRI':'OCT-'+(i+1),
        serviceName:economy?'Octopus Economy':priority?'Octopus Priority':'Octopus Logistics '+(i+1),
        currency:'USD',priceMinor:o.priceMinor,cnyMinor:o.cnyMinor,fxDate:o.fxDate,
        daysMin:o.daysMin,daysMax:o.daysMax,source:'live'
      };
    });
    return Response.json({options:services},{headers:{"Cache-Control":"private, no-store"}});
  } catch {return Response.json({}, {status:503});}
}
