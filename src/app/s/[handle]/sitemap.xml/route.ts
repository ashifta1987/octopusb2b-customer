import { readPublicStore } from "@/lib/hosted-store-server";
import { xmlForStore } from "@/lib/store-seo";
export const dynamic = "force-dynamic";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ handle: string }> },
) {
  const { handle } = await params;
  const shop = await readPublicStore(handle);
  const headers = {
    "Cache-Control": "no-store",
    "Content-Type": "application/xml; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  };
  return shop
    ? new Response(xmlForStore(handle, shop), { headers })
    : new Response(null, { status: 404, headers });
}
