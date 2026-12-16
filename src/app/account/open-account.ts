"use server";

import {workspace} from "@/lib/customer-workspace";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

/**
 * Give a signed-in user an account, so that signing in is all it takes to use
 * the app.
 *
 * Every customer-facing feature here is scoped to an organisation: orders,
 * quotes, the wallet, documents, dropship, the warehouse, brand jobs, pools,
 * turnkey enquiries. Their RLS policies all read
 * `org_id in (select my_org_ids())`, so a user with no organisation can see
 * nothing, whatever the screens do. Rather than weaken those policies, every
 * user gets an organisation of their own — named after them until they
 * replace it with a registered company name in Settings.
 *
 * Called from /auth/callback on the way in, so nobody ever meets a company
 * form, and from the fallback states if that ever failed.
 *
 * Goes through complete_onboarding rather than writing organizations and
 * org_members directly: that function is also what opens the wallet and
 * receivable accounts, and it carries the authorisation check.
 */
export async function openAccount(): Promise<FormState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in first." };

  // Read what we already hold, so a personal account never blanks a profile
  // field that was filled in earlier: complete_onboarding overwrites phone
  // and country with whatever it is handed.
  /* Staff do not get a customer account. organizations has a trigger that
     seeds company_services, and division_write_guard() rejects that write for
     a staff user who is not in the right division — verified against the live
     database: the same call that succeeds for a customer raises
     FORBIDDEN_DIVISION for a staff account. Staff work in the back office, so
     there is nothing to create here. */
  const { data: staff, error: staffError } = await rpc(supabase, "is_staff");
  if (staffError) return { ok: false, message: "We could not verify your account. Please retry." };
  const memberships = await rpc(supabase, "my_org_ids");
  if (memberships.error) return { ok: false, message: "We could not check your company. Please retry." };
  if (memberships.data?.length) return { ok: true, message: "Your account is already open." };
  if (staff) {
    return {
      ok: false,
      message: "This is an Octopus staff login. Use the back office, or sign in with a customer account.",
    };
  }

  const pending=await workspace(supabase,"invitations");
  if(pending.error||pending.data?.length)return {ok:false,message:"Check your company invitations before creating an account."};
  const { data: me } = await supabase
    .from("profiles")
    .select("full_name, phone, country")
    .eq("id", user.id)
    .maybeSingle<{ full_name: string | null; phone: string | null; country: string | null }>();

  const metaName =
    typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : null;
  const name =
    (me?.full_name || metaName || user.email?.split("@")[0] || "").trim().slice(0, 200) ||
    "My account";

  const { error } = await rpc(supabase, "complete_onboarding", {
    p_full_name: name,
    // organizations.name. Shown as the account name and editable in Settings
    // before it ever reaches an invoice.
    p_company: name,
    p_country: me?.country ?? null,
    p_phone: me?.phone ?? null,
    p_business_type: null,
  } as never);

  if (error) {
    if (error.message.includes("TEAM_INVITATION_PENDING"))
      return { ok: false, message: "Review your team invitation to join your company." };
    if (error.message.includes("CUSTOMER_ACCOUNT_REQUIRED"))
      return { ok: false, message: "Use your customer email to open a customer account." };
    console.error("[account] open personal account failed:", error.code);
    return { ok: false, message: "We could not open your account just now. Nothing was created — try again." };
  }

  revalidatePath("/", "layout");
  return { ok: true, message: "Your account is open." };
}
