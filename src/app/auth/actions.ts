"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { guestHome } from "@/lib/guest-website";

/**
 * Sign out.
 *
 * A Server Action, not a link: signing out changes state, so it must be a
 * POST. A GET link would let any page — or a prefetch — sign the user out.
 * supabase.auth.signOut() clears the session cookies through the same cookie
 * handler the rest of the app uses, and a Server Action is allowed to write
 * them.
 */
export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect(guestHome);
}
