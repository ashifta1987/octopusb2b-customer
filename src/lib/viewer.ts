import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";

/**
 * The signed-in user, once per request.
 *
 * supabase.auth.getUser() is a network call to the auth server — it verifies
 * the token rather than trusting the cookie — so it is not free. The shell
 * called it to show the email, and then every page called getViewer(), which
 * called it again and added my_org_ids(): three round trips before a page
 * fetched any of its own content. React's cache() collapses the repeats
 * within one render, so each request now makes one auth call and one
 * my_org_ids call, whoever asks.
 */
export const getUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

/**
 * Who is looking: signed in or not, and how many organisations they belong to.
 * `my_org_ids()` is the backend's own answer — we never filter by org
 * ourselves, RLS does that. This only chooses between the full screen and the
 * "join or create a company" state.
 */
export const getViewer = cache(async () => {
  const supabase = await createClient();
  // The database uses this request's own session and RLS. Discard its
  // answer unless the auth service independently confirms the user.
  const [user, { data, error }] = await Promise.all([
    getUser(),
    rpc(supabase, "my_org_ids"),
  ]);
  if (!user) return { supabase, user: null, orgIds: [] as string[] };
  if (error) console.error("[viewer] my_org_ids failed:", error.message);
  return { supabase, user, orgIds: data ?? [] };
});
