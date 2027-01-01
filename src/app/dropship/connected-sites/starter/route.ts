import { readFileSync } from "node:fs";
import { join } from "node:path";
export const dynamic = "force-static";
export function GET() {
  let source = readFileSync(join(process.cwd(), "examples/independent-site/server.mjs"), "utf8");
  if(process.env.VERCEL_ENV==="preview" || process.env.NEXT_PUBLIC_PORTAL_ENV==="preview"){
    const host=process.env.VERCEL_URL;
    if(!host || !/^[a-z0-9-]+[.]vercel[.]app$/.test(host))
      return new Response("Preview host unavailable.",{status:503});
    source=source.replace("https://app.octopusb2b.com/api/storefront/v1","https://"+host+"/api/storefront/v1");
  }
  return new Response(source, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": 'attachment; filename="octopus-store.mjs"',
      "X-Content-Type-Options": "nosniff",
    },
  });
}
