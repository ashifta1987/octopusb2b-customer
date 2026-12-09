/**
 * Public URL for an image stored in Supabase Storage.
 *
 * turnkey_projects.hero_image_path holds two shapes, both live:
 *   - a relative key, e.g. "turnkey/catalogue/1-robotic-cafe.jpg"  (300 rows)
 *   - a full URL into the public `banners` bucket                   (25 rows)
 *
 * Confirmed against the database: all 300 relative keys resolve to real
 * objects in the `site-media` bucket, which is public, and none are missing.
 * The mother app whitelists exactly this path shape for next/image, so it is
 * the live pattern rather than a guess.
 */
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

export function publicMediaUrl(path: string | null | undefined, bucket = "site-media"): string | null {
  const p = path?.trim();
  if (!p) return null;
  if (/^https?:\/\//i.test(p)) return p; // already a full URL
  if (!SUPABASE_URL) return null;
  const key = p.replace(/^\/+/, "");
  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
}
