"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

/**
 * Company details for verification — BRIEF §3C submit_kyc. WRITE, wired, not
 * exercised. Whether this also CREATES an organisation for a user who has none
 * is not known: no create/join-organisation function exists (GAPS).
 */
export async function submitCompany(_prev: FormState, form: FormData): Promise<FormState> {
  const get = (k: string) => String(form.get(k) ?? "").trim().slice(0, 300);
  const v = {
    p_company: get("company"),
    p_reg_no: get("reg_no"),
    p_address: get("address"),
    p_contact: get("contact"),
    p_email: get("email"),
    p_phone: get("phone"),
  };
  if (!v.p_company || !v.p_reg_no || !v.p_address) {
    return { ok: false, message: "Registered name, registration number and address are all needed — they go on your invoices." };
  }
  if (!v.p_contact || !v.p_email) return { ok: false, message: "Add a contact name and email." };

  const supabase = await createClient();
  const { error } = await rpc(supabase, "submit_kyc", v);
  if (error) {
    console.error("[settings] submit_kyc failed:", error.message);
    return { ok: false, message: "We could not submit your company details. Nothing was saved — try again." };
  }
  revalidatePath("/settings");
  return { ok: true, message: "Submitted for verification. We will tell you when it is done." };
}
