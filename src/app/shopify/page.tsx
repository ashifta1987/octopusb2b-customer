import { redirect } from "next/navigation";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { readDsChannels } from "@/lib/untyped";
import { destinations, shopName, storeDestination } from "@/lib/shopify-links";

export const dynamic = "force-dynamic";

export default async function ShopifyEntry({searchParams}:{
  searchParams:Promise<{shop?:string;view?:string}>
}) {
  const {shop,view="dashboard"} = await searchParams;
  if (typeof shop !== "string" || !shopName(shop) || !destinations.has(view)) redirect("/integrations");
  const {user,orgIds,supabase} = await getViewer();
  if (!user) {
    const next = "/shopify?" + new URLSearchParams({shop,view});
    redirect("/sign-in?next=" + encodeURIComponent(next));
  }
  if (orgIds.length !== 1) redirect("/integrations?shopify=mismatch");
  const {data,error} = await rpc(supabase,"ds_channels_page");
  if (error) redirect("/integrations?shopify=unavailable");
  const target = storeDestination(readDsChannels(data).connections,shop,view);
  redirect(target ?? "/integrations?shopify=mismatch");
}
