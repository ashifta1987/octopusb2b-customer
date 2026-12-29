import { authorization } from "@/lib/site-assistant";
import { live, json } from "@/lib/store-mcp-server";
export function GET(req:Request){return live(req)?json(authorization):new Response(null,{status:404});}
