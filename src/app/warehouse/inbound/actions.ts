"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import { GUARDED_MESSAGE, GUESSED_PAYLOAD_WRITES } from "@/lib/guarded";
import type { FormState } from "@/components/forms";

/**
 * Book an inbound — wh_create_asn. WRITE, SHIPPED OFF.
 * p_lines is untyped Json; the shape below is a guess from wh_asn_lines
 * columns: [{ item_id, expected_qty, cartons }]. See src/lib/guarded.ts.
 */
export async function bookInbound(_prev: FormState, form: FormData): Promise<FormState> {
  const item = String(form.get("item_id") ?? "");
  const qty = Number.parseInt(String(form.get("qty") ?? "").replace(/[^\d]/g, ""), 10);
  const cartons = Number.parseInt(String(form.get("cartons") ?? "0"), 10) || 0;
  const pallets = Number.parseInt(String(form.get("pallets") ?? "0"), 10) || 0;
  const date = String(form.get("expected") ?? "");
  if (!item) return { ok: false, message: "Choose the product that is arriving." };
  if (!(qty >= 1)) return { ok: false, message: "Enter the quantity arriving." };
  if (!date) return { ok: false, message: "Enter the expected date." };

  if (!GUESSED_PAYLOAD_WRITES.wh_create_asn) return { ok: false, message: GUARDED_MESSAGE };

  const supabase = await createClient();
  const [{ data: org }, { data: warehouse }] = await Promise.all([rpc(supabase, "my_org_id"), rpc(supabase, "default_warehouse_code")]);
  if (!org || !warehouse) return { ok: false, message: "Your warehouse account could not be found. Ask Support." };

  const note = [String(form.get("transport") ?? ""), String(form.get("handling") ?? "")].filter(Boolean).join("\n");
  const { error } = await rpc(supabase, "wh_create_asn", {
    p_org: org,
    p_warehouse: warehouse,
    p_expected_date: date,
    p_pallets: pallets,
    p_cartons: cartons,
    p_note: note,
    p_lines: [{ item_id: item, expected_qty: qty, cartons }],
    ...(form.get("source") ? { p_source: String(form.get("source")) } : {}),
  });
  if (error) {
    console.error("[inbound] wh_create_asn failed:", error.message);
    return { ok: false, message: "We could not book the inbound. Nothing was booked — try again." };
  }
  revalidatePath("/warehouse");
  return { ok: true, message: "Inbound booked. Put the ASN number on the paperwork." };
}
