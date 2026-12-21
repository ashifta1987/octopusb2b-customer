import { randomUUID } from "node:crypto";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, LoadFailed } from "@/components/catalogue/parts";
import { Breadcrumb, Intro, PageHead } from "@/components/detail";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { readWhInventory } from "@/lib/untyped";
import { destinations } from "@/lib/shipping-parcel";
import { freightRef, resolveFreight } from "@/lib/sea-freight.server";
import { deliveryBook } from "@/lib/delivery.server";
import { initialDelivery } from "@/lib/delivery";
import { ShipmentForm } from "./shipment-form";
import { requestShipment } from "./actions";

export const dynamic="force-dynamic";

export default async function ShipmentRequestPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const {user,orgIds,supabase}=await getViewer();
  const gate=gateState(user,orgIds,"shipment requests","Warehouse accounts");
  if(gate) return <Shell>{gate}</Shell>;
  const {data:org}=await rpc(supabase,"my_org_id");
  if(!org || !orgIds.includes(org)) return <Shell><LoadFailed what="Company details" /></Shell>;
  const q=await searchParams;
  const ref=freightRef(q);
  const context=ref ? await resolveFreight(supabase,org,ref) : null;
  if(ref===false || (ref && !context)) return <Shell>
    <PageHead title="Sea freight request unavailable" />
    <Intro>Check your company and the current status of the order or project. This link may be out of date.</Intro>
    <ButtonLink href="/requests?path=shipment">View shipment requests</ButtonLink>
  </Shell>;
  const mode=q.mode==="air" || q.mode==="sea"?q.mode:"review";
  const [inventory,account,book]=await Promise.all([
    ref ? null : rpc(supabase,"wh_portal_inventory",{p_org:org}),
    ref ? null : supabase.from("wh_clients").select("status").eq("org_id",org).maybeSingle().returns<{status:string}|null>(),
    mode==="sea" ? deliveryBook(org) : null,
  ]);
  if(inventory?.error || account?.error) return <Shell><LoadFailed what="Warehouse availability" /></Shell>;
  const stock=account?.data?.status==="active" && inventory ? readWhInventory(inventory.data).flatMap(r=>
    r.id && r.sku && r.status==="active" && r.available && r.available>0 ?
      [{id:r.id,sku:r.sku,name:r.name??r.sku,available:r.available}]:[]) : [];
  const preferred=context?.country || (!ref && typeof q.country==="string" && destinations.includes(q.country)?q.country:"");
  const address=book ? initialDelivery(book,preferred,"",context?.city??"") : undefined;
  const country=address && destinations.includes(address.country) ? address.country : preferred;
  const title=mode==="sea" ? "Request a sea freight quote" : "Request a shipment";
  const estimate=mode==="air" && country && typeof q.estimate==="string" && q.estimate.length<=200 && !/[\r\n]/.test(q.estimate)?q.estimate:"";
  return <Shell>
    <Breadcrumb items={[{label:"Warehouse stock",href:"/warehouse"},{label:title}]} />
    <PageHead title={title} actions={<ButtonLink href="/requests?path=shipment">Shipment requests</ButtonLink>} />
    <Intro>{mode==="sea" ? "Check the goods and delivery address. Our team will reply with freight charges and estimated delivery time. This request does not change your order." : "Tell our warehouse what to send and where. We’ll check the route and costs for your approval before booking."}</Intro>
    <ShipmentForm key={JSON.stringify([org,ref,context?.stage,mode,country,q.sku,estimate])} context={context} address={address} scope={user ? user.id+":"+org : ""} action={requestShipment.bind(null,randomUUID(),org,ref,context)} stock={stock}
      initialSku={stock.find(r=>r.id===q.sku)?.id} initialCountry={country} initialMode={mode} estimate={estimate} />
  </Shell>;
}
