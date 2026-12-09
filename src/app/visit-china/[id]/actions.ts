"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import { PASSPORT_BUCKET, PASSPORT_URL_SECONDS } from "@/lib/passport-storage";
import type { FormState } from "@/components/forms";

/*
 * Passport actions. NOTHING here logs a storage path or an error message that
 * might contain one: failures log a fixed string only.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Register an uploaded copy — tk_add_trip_passport. WRITE, wired, not exercised. */
export async function registerPassport(input: {
  id: string;
  tripId: string;
  fullName: string;
  path: string;
  position: number;
}): Promise<{ ok: boolean; message: string }> {
  const name = input.fullName.trim().slice(0, 120);
  if (!UUID.test(input.id) || !UUID.test(input.tripId)) return { ok: false, message: "Something went wrong. Try again." };
  if (!name) return { ok: false, message: "Add the traveller's full name, as printed in the passport." };

  const supabase = await createClient();
  const { error } = await rpc(supabase, "tk_add_trip_passport", {
    p_id: input.id,
    p_trip: input.tripId,
    p_full_name: name,
    p_path: input.path,
    p_position: input.position,
  });
  if (error) {
    console.error("[passport] tk_add_trip_passport failed (details withheld)");
    return { ok: false, message: "The passport could not be saved. Nothing was kept — try again." };
  }
  revalidatePath(`/visit-china/${input.tripId}`);
  return { ok: true, message: "Passport received." };
}

/**
 * A 60-second signed URL for one passport copy. The path is read server-side
 * (RLS decides whether this user may see the row) and never returned — only
 * the short-lived URL is.
 */
export async function passportLink(travellerId: string): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  if (!UUID.test(travellerId)) return { ok: false, message: "Passport not found." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tk_trip_travellers")
    .select("file_path")
    .eq("id", travellerId)
    .maybeSingle()
    .returns<{ file_path: string } | null>();
  if (error || !data?.file_path) {
    console.error("[passport] lookup failed (details withheld)");
    return { ok: false, message: "This passport could not be opened." };
  }
  const signed = await supabase.storage.from(PASSPORT_BUCKET).createSignedUrl(data.file_path, PASSPORT_URL_SECONDS);
  if (signed.error || !signed.data?.signedUrl) {
    console.error("[passport] signed URL failed (details withheld)");
    return { ok: false, message: "This passport could not be opened." };
  }
  return { ok: true, url: signed.data.signedUrl };
}

/**
 * Delete a passport copy — tk_delete_trip_passport, then remove the stored
 * file. WRITE, wired, not exercised. The path is read before the row goes, so
 * the exact object is removed; the function's own return value is ignored.
 */
export async function deletePassport(_prev: FormState, form: FormData): Promise<FormState> {
  const id = String(form.get("traveller_id") ?? "");
  const trip = String(form.get("trip_id") ?? "");
  if (!UUID.test(id)) return { ok: false, message: "Traveller not found. Refresh the page." };
  if (form.get("confirm") !== "yes") return { ok: false, message: "Tick the box to confirm." };

  const supabase = await createClient();
  const { data: row } = await supabase
    .from("tk_trip_travellers")
    .select("file_path")
    .eq("id", id)
    .maybeSingle()
    .returns<{ file_path: string } | null>();

  const { error } = await rpc(supabase, "tk_delete_trip_passport", { p_id: id });
  if (error) {
    console.error("[passport] tk_delete_trip_passport failed (details withheld)");
    return { ok: false, message: "The passport could not be deleted just now. Try again, or ask Support." };
  }
  if (row?.file_path) {
    const removed = await supabase.storage.from(PASSPORT_BUCKET).remove([row.file_path]);
    if (removed.error) console.error("[passport] storage remove failed (details withheld)");
  }
  revalidatePath(`/visit-china/${trip}`);
  return { ok: true, message: "Passport deleted." };
}
