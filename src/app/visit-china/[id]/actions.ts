"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

/**
 * Delete a passport copy — tk_delete_trip_passport. WRITE, wired, not
 * exercised. The function returns a string (probably the storage path).
 * It is deliberately discarded: never logged, never returned to the browser.
 */
export async function deletePassport(_prev: FormState, form: FormData): Promise<FormState> {
  const id = String(form.get("traveller_id") ?? "");
  const trip = String(form.get("trip_id") ?? "");
  if (!id) return { ok: false, message: "Traveller not found. Refresh the page." };
  if (form.get("confirm") !== "yes") return { ok: false, message: "Tick the box to confirm." };

  const supabase = await createClient();
  const { error } = await rpc(supabase, "tk_delete_trip_passport", { p_id: id });
  if (error) {
    // Log the code path only — the message could carry a storage path.
    console.error("[trip] tk_delete_trip_passport failed (details withheld)");
    return { ok: false, message: "The passport could not be deleted just now. Try again, or ask Support." };
  }
  revalidatePath(`/visit-china/${trip}`);
  return { ok: true, message: "Passport deleted." };
}
