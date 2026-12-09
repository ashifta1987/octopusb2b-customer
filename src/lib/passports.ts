import { rpc } from "@/lib/rpc";
import type { getViewer } from "@/lib/viewer";

type Supabase = Awaited<ReturnType<typeof getViewer>>["supabase"];

/**
 * The passport retention promise shown beside every upload (BRIEF §6). The
 * number of days comes from tk_passport_retention_days() — never a literal.
 */
export async function retentionText(supabase: Supabase) {
  const { data, error } = await rpc(supabase, "tk_passport_retention_days");
  if (error) console.error("[passports] tk_passport_retention_days failed:", error.message);
  const days = typeof data === "number" && data > 0 ? data : null;
  return (
    "Passport copies are stored encrypted in a private store, opened only through links that expire after 60 seconds, " +
    "deleted whenever you ask, and purged automatically " +
    (days ? `${days} days after the trip ends.` : "after the trip ends.")
  );
}
