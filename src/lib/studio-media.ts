import "server-only";
import { createClient } from "@supabase/supabase-js";
import { mediaName, validId } from "./studio-content";
import { getViewer } from "./viewer";
export async function serveMedia(filename: string, handle?: string) {
  const id = mediaName(filename);
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'none'",
  };
  const missing = () => new Response(null, { status: 404, headers });
  if (!id || (handle !== undefined && !validId(handle))) return missing();
  const client = handle
    ? createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { autoRefreshToken: false, persistSession: false } },
      )
    : (await getViewer()).supabase;
  const db = client as unknown as {
    rpc(
      name: string,
      args: object,
    ): PromiseLike<{ data: unknown; error: unknown }>;
  };
  const { data, error } = await db.rpc("ds_studio_asset", {
    p_id: id,
    p_handle: handle ?? null,
  });
  if (error || typeof data !== "string") return missing();
  return new Response(new Uint8Array(Buffer.from(data, "base64")), {
    headers: { ...headers, "Content-Type": "image/webp" },
  });
}
