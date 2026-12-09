"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

/**
 * "Join or create a company" — BRIEF §3b complete_onboarding. WRITE, wired,
 * not exercised. Writes the profile; if the user has no organisation it
 * creates one, makes them owner and opens the wallet and receivable accounts.
 * Called by a user who already has an organisation, it updates that one.
 */
export async function completeOnboarding(_prev: FormState, form: FormData): Promise<FormState> {
  const get = (k: string, max = 200) => String(form.get(k) ?? "").trim().slice(0, max);
  const v = {
    p_full_name: get("full_name"),
    p_company: get("company"),
    p_country: get("country"),
    p_phone: get("phone", 40),
    p_business_type: get("business_type", 60),
    city: get("city", 120),
  };
  if (!v.p_full_name) return { ok: false, message: "Add your full name." };
  if (!v.p_company) return { ok: false, message: "Add your company's registered name — it goes on your invoices." };
  if (!v.p_country) return { ok: false, message: "Add the country your company is registered in." };
  if (!v.p_phone) return { ok: false, message: "Add a phone number." };
  // The values already in the database (BRIEF §3c). Nothing else is sent.
  if (!["Manufacturer", "Retailer / e-commerce", "Owner / director"].includes(v.p_business_type)) {
    return { ok: false, message: "Choose the kind of business." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in first." };

  const { error } = await rpc(supabase, "complete_onboarding", {
    p_full_name: v.p_full_name,
    p_company: v.p_company,
    p_country: v.p_country,
    p_phone: v.p_phone,
    p_business_type: v.p_business_type,
    ...(v.city ? { p_city: v.city } : {}),
  });
  if (error) {
    console.error("[onboarding] complete_onboarding failed:", error.message);
    return { ok: false, message: "We could not set up your company just now. Nothing was created — try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Your company account is ready. Ordering, RFQs, the wallet and documents are now open to you." };
}
