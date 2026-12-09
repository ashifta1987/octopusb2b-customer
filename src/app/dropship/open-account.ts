"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

/**
 * Open a dropship account for someone who has no company.
 *
 * Dropship is personal-account friendly by product decision, but every
 * dropship row in the database is scoped to an organisation — the import
 * list, listings, markets, orders, settings and the plan all carry org_id,
 * and their RLS policies read `org_id in (select my_org_ids())`. So the
 * account a personal buyer gets IS an organisation; it is simply named after
 * them rather than after a registered company, and it is created here in one
 * click instead of behind a six-field company form.
 *
 * Nothing about the schema or the policies changes. The registered company
 * name and tax number are still asked for in Settings before the first order,
 * because that is where they actually matter: the invoice and the customs
 * paperwork.
 *
 * Goes through complete_onboarding rather than writing organizations and
 * org_members directly — that function is the one that also opens the wallet
 * and receivable accounts, and it carries the authorisation check.
 */
export async function openDropshipAccount(): Promise<FormState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in first." };

  // Read what we already hold, so a personal account never blanks a profile
  // field that was filled in earlier: complete_onboarding overwrites phone
  // and country with whatever it is handed.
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
    console.error("[dropship] open personal account failed:", error.message);
    return { ok: false, message: "We could not open your account just now. Nothing was created — try again." };
  }

  revalidatePath("/", "layout");
  return { ok: true, message: "Your account is open. Dropship stock and prices are now visible." };
}
