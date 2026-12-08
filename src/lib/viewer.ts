import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";

/**
 * Who is looking: signed in or not, and how many organisations they belong to.
 * `my_org_ids()` is the backend's own answer — we never filter by org ourselves,
 * RLS does that. This is only used to choose between the full screen and the
 * "join or create a company" state.
 */
export async function getViewer() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, orgIds: [] as string[] };

  const { data, error } = await rpc(supabase, "my_org_ids");
  if (error) console.error("[viewer] my_org_ids failed:", error.message);
  return { supabase, user, orgIds: data ?? [] };
}
