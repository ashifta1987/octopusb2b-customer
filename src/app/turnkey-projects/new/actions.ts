"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

/**
 * Start a turnkey enquiry — tk_submit_enquiry. WRITE, wired, not exercised.
 * All arguments are typed and required. Unknown floor area is sent as 0 and
 * "something else" as an empty catalogue project: both are decisions to check
 * (NIGHT-REPORT). Delivery terms, power and water have no parameter and go in
 * p_plan.
 */
export async function submitEnquiry(_prev: FormState, form: FormData): Promise<FormState> {
  const title = String(form.get("title") ?? "").trim().slice(0, 200);
  const catalogue = String(form.get("catalogue_project") ?? "");
  const city = String(form.get("city") ?? "").trim();
  const country = String(form.get("country") ?? "").trim();
  const area = Number.parseFloat(String(form.get("area") ?? "").replace(/[^\d.]/g, "")) || 0;
  const budget = Math.round((Number.parseFloat(String(form.get("budget") ?? "").replace(/[^\d.]/g, "")) || 0) * 100);
  const open = String(form.get("open_on") ?? "");
  const plan = [
    String(form.get("plan") ?? "").trim(),
    form.get("terms") && `Delivery terms: ${form.get("terms")}`,
    form.get("power") && `Power supply: ${form.get("power")}`,
    form.get("water") && `Water and drainage: ${form.get("water")}`,
  ]
    .filter(Boolean)
    .join("\n");

  if (!title) return { ok: false, message: "Give the project a name, e.g. “Laundry, 18 machines, Dubai”." };
  if (!city || !country) return { ok: false, message: "Say where the site is." };
  if (!(budget > 0)) return { ok: false, message: "An indicative budget tells us which grade of equipment to quote." };
  if (!open) return { ok: false, message: "Add a target opening date, even a rough one." };

  const supabase = await createClient();
  const { data: org } = await rpc(supabase, "my_org_id");
  if (!org) return { ok: false, message: "A turnkey enquiry belongs to a company account. Join or create one first." };

  const { error } = await rpc(supabase, "tk_submit_enquiry", {
    p_org: org,
    p_title: title,
    p_catalogue_project: catalogue,
    p_city: city,
    p_country: country,
    p_floor_area_m2: area,
    p_budget_cents: budget,
    p_plan: plan,
    p_target_open_on: open,
  });
  if (error) {
    console.error("[turnkey-new] tk_submit_enquiry failed:", error.message);
    return { ok: false, message: "We could not send the enquiry. Nothing was sent — try again." };
  }
  revalidatePath("/turnkey-projects");
  return { ok: true, message: "Enquiry sent. A survey drawing comes back within a week." };
}
