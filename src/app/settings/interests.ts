"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

/** The exact values save_company_interests accepts (BRIEF §3c). */
const SERVICES = ["sourcing", "dropship", "3pl", "pools", "brand", "turnkey"] as const;

/**
 * save_company_interests(p_services) — WRITE, wired, not exercised.
 * There is no read function for the saved list and company_interests is not
 * one of the approved direct reads, so the form cannot pre-tick what is
 * already saved. Saving is treated as replacing the list, and at least one
 * service is required so a blank form can never wipe it.
 */
export async function saveInterests(_prev: FormState, form: FormData): Promise<FormState> {
  const picked = form.getAll("services").map(String).filter((v): v is (typeof SERVICES)[number] => (SERVICES as readonly string[]).includes(v));
  if (picked.length === 0) return { ok: false, message: "Tick at least one service." };

  const supabase = await createClient();
  const { error } = await rpc(supabase, "save_company_interests", { p_services: picked });
  if (error) {
    console.error("[settings] save_company_interests failed:", error.message);
    return { ok: false, message: "Your choices did not save. Try again." };
  }
  revalidatePath("/settings");
  return { ok: true, message: "Saved." };
}
