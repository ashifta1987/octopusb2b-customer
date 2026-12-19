"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";

/*
 * Quote cart (multi-product quote list) writes. BRIEF §3C:
 * quote_list_update_details, quote_list_remove, quote_list_submit.
 * ALL WRITES — wired, NOT exercised during the overnight build.
 */

export type ActionState = { ok: boolean; message: string } | null;

function int(v: FormDataEntryValue | null) {
  const raw=String(v??"").trim();
  return /^\d{1,9}$/.test(raw)?Number(raw):NaN;
}
function cents(v: FormDataEntryValue | null) {
  const s=String(v??"").trim();
  if(!s)return undefined;
  if(!/^\d{1,9}(\.\d{1,2})?$/.test(s))return NaN;
  const [d,f=""]=s.split(".");
  return Number(d)*100+Number(f.padEnd(2,"0"));
}

export async function updateLine(_prev: ActionState, form: FormData): Promise<ActionState> {
  const item = String(form.get("item") ?? "");
  const qty = int(form.get("qty"));
  if (!item) return { ok: false, message: "Line not found. Refresh the page." };
  if (!(qty >= 1)) return { ok: false, message: "Enter a quantity of at least 1." };
  const target = cents(form.get("target"));
  if(target!==undefined && !(target>0))return {ok:false,message:"Use a positive price with up to two decimal places."};
  const customisation = String(form.get("customisation") ?? "").trim().slice(0, 1000);

  const supabase = await createClient();
  const { error } = await rpc(supabase, "quote_list_update_details", {
    p_item: item,
    p_quantity: qty,
    ...(target !== undefined ? { p_target_price_minor: target } : {}),
    ...(customisation ? { p_customisation: customisation } : {}),
  });
  if (error) {
    console.error("[cart] quote_list_update_details failed:", error.message);
    return { ok: false, message: "That change did not save. Try again." };
  }
  revalidatePath("/cart");
  return { ok: true, message: "Saved." };
}

export async function removeLine(form: FormData): Promise<void> {
  const item = String(form.get("item") ?? "");
  if (!item) return;
  const supabase = await createClient();
  const { error } = await rpc(supabase, "quote_list_remove", { p_item: item });
  if (error) console.error("[cart] quote_list_remove failed:", error.message);
  revalidatePath("/cart");
}

export async function submitList(_prev: ActionState, form: FormData): Promise<ActionState> {
  const country = String(form.get("country") ?? "").trim();
  const city = String(form.get("city") ?? "").trim();
  const terms = String(form.get("terms") ?? "").trim();
  const neededBy = String(form.get("needed_by") ?? "").trim();
  const consolidate = form.get("consolidate") === "yes";
  const extra = String(form.get("notes") ?? "").trim();
  if (!country) return { ok: false, message: "Choose a destination country." };

  // quote_list_submit takes destination + free-text notes only. Delivery terms,
  // needed-by date and the consolidation wish are passed in the notes so they
  // reach the sourcing team. (Decision to check — see NIGHT-REPORT.md.)
  const notes = [
    terms && `Delivery terms requested: ${terms}`,
    neededBy && `Needed by: ${neededBy}`,
    consolidate && "Consolidate into one shipment where the factory allows it.",
    extra,
  ]
    .filter(Boolean)
    .join("\n");

  const supabase = await createClient();
  const { error } = await rpc(supabase, "quote_list_submit", {
    p_destination_country: country,
    ...(city ? { p_destination_city: city } : {}),
    ...(notes ? { p_notes: notes } : {}),
    p_idem: String(form.get("idem") ?? randomUUID()),
  });
  if (error) {
    console.error("[cart] quote_list_submit failed:", error.message);
    return { ok: false, message: "We could not send the request just now. Nothing was sent — try again." };
  }
  revalidatePath("/cart");
  revalidatePath("/requests");
  redirect("/requests?path=rfq");
}
