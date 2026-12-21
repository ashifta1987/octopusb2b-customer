import { publicPolicy } from "@/components/destination-guide";
import { parseTrial } from "@/lib/shipping-parcel";
import { getUser } from "@/lib/viewer";
import { createClient } from "@/lib/supabase/server";
import { appUrl } from "@/lib/hosts";

export async function POST(request:Request) {
  const [user,supabase]=await Promise.all([getUser(),createClient()]);
  if(!user) return Response.json({}, {status:401});
  const raw=await request.text();
  const parcel=raw.length<=800 ? parseTrial(raw) : null;
  if(!parcel) return Response.json({}, {status:400});
  try {
    const db=supabase as unknown as {rpc:(name:"issue_shipping_trial")=>Promise<{data:string|null;error:unknown}>};
    const {data:ticket,error}=await db.rpc("issue_shipping_trial");
    if(error || !ticket) throw Error();
    if(ticket==="verification") return Response.json({}, {status:403});
    if(ticket==="limited") return Response.json({}, {status:429});
    const r=await fetch(appUrl("hq","/api/v1/shipping-trial"),{
      method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",redirect:"error",
      signal:AbortSignal.timeout(25000),body:JSON.stringify({ticket,parcel})
    });
    if(!r.ok) return Response.json({}, {status:r.status===400?400:503});
    const {options}=await r.json();
    if(!Array.isArray(options)) throw Error();
    const titles:Record<string,string>={
  "OCT-SAV": "Octopus Saver",
  "OCT-ECO": "Octopus Economy",
  "OCT-STD": "Octopus Standard",
  "OCT-PRI": "Octopus Priority",
  "OCT-DIR": "Octopus Priority Direct",
  "OCT-SEL": "Octopus Priority Select",
  "OCT-LGT": "Octopus Light Parcel",
  "OCT-PKT": "Octopus Tracked Packet",
  "OCT-PEX": "Octopus Postal Express",
  "OCT-PEM": "Octopus Postal Economy"
};
    const valid=options.filter(o=>o?.source==="live" && o.currency==="USD" &&
      typeof o.serviceCode==="string" && Number.isSafeInteger(o.priceMinor) && o.priceMinor>0);
    if(options.length && !valid.length) throw Error();
    const services=valid.map((o,i)=>{
      return {
        ...publicPolicy(o.importRule,o.area),
        serviceCode:Object.prototype.hasOwnProperty.call(titles,o.serviceCode)?o.serviceCode:"OCT-"+(i+1),
        serviceName:Object.prototype.hasOwnProperty.call(titles,o.serviceCode)?titles[o.serviceCode]:"Octopus Logistics "+(i+1),
        currency:'USD',priceMinor:o.priceMinor,cnyMinor:o.cnyMinor,fxDate:o.fxDate,
        daysMin:o.daysMin,daysMax:o.daysMax,source:'live',
        dutyTerms:o.dutyTerms==="DDP"||o.dutyTerms==="DAP"?o.dutyTerms:null
      };
    });
    return Response.json({options:services},{headers:{"Cache-Control":"private, no-store"}});
  } catch {return Response.json({}, {status:503});}
}
