"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

import { redirect } from "next/navigation";
import { codes, tomorrow } from "./options";
export async function submitEnquiry(_prev: FormState, form: FormData): Promise<FormState> {
  const title = String(form.get("title") ?? "").trim();
  const catalogue = String(form.get("catalogue_project") ?? "");
  const city = String(form.get("city") ?? "").trim();
  const country = String(form.get("country") ?? "").trim();
  const rawArea = String(form.get("area") ?? "").trim();
  const area = rawArea ? Number(rawArea) : null;
  const rawBudget = String(form.get("budget") ?? "").trim();
  const budget = Math.round(Number(rawBudget) * 100);
  if (area !== null && (!/^\d+(\.\d+)?$/.test(rawArea) || !(area > 0 && area <= 1000000)))
    return { ok: false, message: "Enter a floor area above zero up to 1,000,000 m² or leave it blank." };
  if (!/^\d+(\.\d{1,2})?$/.test(rawBudget) || !Number.isSafeInteger(budget))
    return { ok: false, message: "Enter a USD budget with up to two decimal places." };
  const open = String(form.get("open_on") ?? "");
  const plan = [
    String(form.get("plan") ?? "").trim(),
    form.get("terms") && `Delivery terms: ${form.get("terms")}`,
    form.get("power") && `Power supply: ${form.get("power")}`,
    form.get("water") && `Water and drainage: ${form.get("water")}`,
  ]
    .filter(Boolean)
    .join("\n");

  if (title.length > 160 || city.length > 120 || !codes.includes(country))
    return { ok: false, message: "Check your project name, city and country." };
  if (String(form.get("plan") ?? "").trim().length < 20 || plan.length > 4000)
    return { ok: false, message: "Describe your requirements in at least 20 characters. Keep the combined site details within 4,000 characters." };
  if (!title) return { ok: false, message: "Give the project a name, e.g. “Laundry, 18 machines, Dubai”." };
  if (!city || !country) return { ok: false, message: "Say where the site is." };
  if (!(budget > 0)) return { ok: false, message: "An indicative budget tells us which grade of equipment to quote." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(open) || open < tomorrow() || !Number.isFinite(Date.parse(open)) || new Date(open).toISOString().slice(0,10) !== open) return { ok: false, message: "Choose a future opening date." };

  const supabase = await createClient();
  const { data: org } = await rpc(supabase, "my_org_id");
  if (!org) return { ok: false, message: "Your account is still being set up. Reload the page and try again." };

  const { data, error } = await rpc(supabase, "tk_submit_enquiry", {
    p_org: org,
    p_title: title,
    p_catalogue_project: catalogue,
    p_city: city,
    p_country: country,
    // Generated RPC types omit SQL nullability. Unknown area must be NULL.
    p_floor_area_m2: area as number,
    p_budget_cents: budget,
    p_plan: plan,
    p_target_open_on: open,
  });
  if (error) {
    if (error.message.includes("MEMBERSHIP_LIMIT")) return {ok:false,message:"No requests remaining. Open Plan to check your membership."};
    console.error("[turnkey-new] tk_submit_enquiry failed:", error.message);
    return { ok: false, message: "We could not send the enquiry. Check My projects before retrying." };
  }
  revalidatePath("/turnkey-projects");
  const id = data && typeof data === "object" && "id" in data ? data.id : null;
  redirect(typeof id === "string" ? "/turnkey-projects?project=" + encodeURIComponent(id) + "&result=sent" : "/turnkey-projects");
}
