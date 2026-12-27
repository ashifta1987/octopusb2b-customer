import { serveMedia } from "@/lib/studio-media";
export const dynamic = "force-dynamic";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ filename: string; handle: string }> },
) {
  const p = await params;
  return serveMedia(p.filename, p.handle);
}
