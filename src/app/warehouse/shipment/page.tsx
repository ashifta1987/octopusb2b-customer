import { randomUUID } from "node:crypto";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, LoadFailed } from "@/components/catalogue/parts";
import { Breadcrumb, Intro, PageHead } from "@/components/detail";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { readWhInventory } from "@/lib/untyped";
import { destinations } from "@/lib/shipping-parcel";
import { ShipmentForm } from "./shipment-form";
import { requestShipment } from "./actions";

export const dynamic="force-dynamic";

export default async function ShipmentRequestPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const {user,orgIds,supabase}=await getViewer();
  const gate=gateState(user,orgIds,"shipment requests","Warehouse accounts");
  if(gate) return <Shell>{gate}</Shell>;
  const {data:org}=await rpc(supabase,"my_org_id");
  if(!org || !orgIds.includes(org)) return <Shell><LoadFailed what="Company details" /></Shell>;
  const [inventory,account]=await Promise.all([
    rpc(supabase,"wh_portal_inventory",{p_org:org}),
    supabase.from("wh_clients").select("status").eq("org_id",org).maybeSingle().returns<{status:string}|null>(),
  ]);
  if(inventory.error || account.error) return <Shell><LoadFailed what="Warehouse availability" /></Shell>;
  const stock=account.data?.status==="active" ? readWhInventory(inventory.data).flatMap(r=>
    r.id && r.sku && r.status==="active" && r.available && r.available>0 ?
      [{id:r.id,sku:r.sku,name:r.name??r.sku,available:r.available}]:[]) : [];
  const q=await searchParams;
  const country=typeof q.country==="string" && destinations.includes(q.country)?q.country:"";
  const mode=q.mode==="air" || q.mode==="sea"?q.mode:"review";
  const estimate=mode==="air" && country && typeof q.estimate==="string" && q.estimate.length<=200 && !/[\r\n]/.test(q.estimate)?q.estimate:"";
  return <Shell>
    <Breadcrumb items={[{label:"Warehouse stock",href:"/warehouse"},{label:"Request shipment"}]} />
    <PageHead title="Request a shipment" actions={<ButtonLink href="/requests?path=shipment">Shipment requests</ButtonLink>} />
    <Intro>Tell our warehouse what to send and where. We’ll check the route and costs for your approval before booking.</Intro>
    <ShipmentForm scope={user ? user.id+":"+org : ""} action={requestShipment.bind(null,randomUUID())} stock={stock}
      initialSku={stock.find(r=>r.id===q.sku)?.id} initialCountry={country} initialMode={mode} estimate={estimate} />
  </Shell>;
}
