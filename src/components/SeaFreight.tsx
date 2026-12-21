import Link from "next/link";
import {seaHref, type FreightStage} from "@/lib/sea-freight";

export function SeaFreight({kind,code,stage}:{kind:"order"|"quote"|"project";code:string;stage:FreightStage|null}) {
  if(!stage) return null;
  const dispatch=stage==="dispatch";
  return <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-heading">
    <h2 className="font-semibold">Sea freight · {dispatch?"Before dispatch":"Optional estimate"}</h2>
    <p className="my-2">{dispatch
      ? "Ask our team to confirm the final freight cost and estimated delivery time. Review and approve the quote in Shipment requests before booking."
      : "Our team can estimate the cost and delivery time now. We’ll confirm both when the goods are ready."}</p>
    <div className="flex flex-wrap gap-x-4 gap-y-2">
      <Link className="font-semibold text-primary underline" href={seaHref(kind,code)}>
        {dispatch?"Request final sea freight quote":"Request sea freight estimate"}
      </Link>
      <Link className="text-primary underline" href="/requests?path=shipment">View requests</Link>
    </div>
  </div>;
}
