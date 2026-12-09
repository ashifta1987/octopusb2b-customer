"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Book an inbound — wh_create_asn, shape per BRIEF §3b. WRITE, wired, not
 * exercised. Own p_org; p_warehouse null (the org's preferred warehouse);
 * p_source left at its default. Lines: [{ sku_id, qty }], sku_id an ACTIVE
 * wh_client_skus row of this org, qty a positive integer of at most 7 digits.
 */
export async function bookInbound(_prev: FormState, form: FormData): Promise<FormState> {
  const sku = String(form.get("sku_id") ?? "");
  const qtyRaw = String(form.get("qty") ?? "").replace(/[^\d]/g, "");
  const qty = Number.parseInt(qtyRaw, 10);
  const cartons = Number.parseInt(String(form.get("cartons") ?? "0"), 10) || 0;
  const pallets = Number.parseInt(String(form.get("pallets") ?? "0"), 10) || 0;
  const date = String(form.get("expected") ?? "");
  if (!UUID.test(sku)) return { ok: false, message: "Choose the product that is arriving." };
  if (!(qty >= 1) || qtyRaw.length > 7) return { ok: false, message: "Enter a quantity between 1 and 9,999,999." };
  if (!date) return { ok: false, message: "Enter the expected date." };
  if (date < new Date().toISOString().slice(0, 10)) return { ok: false, message: "The expected date cannot be in the past." };

  const supabase = await createClient();
  const { data: org } = await rpc(supabase, "my_org_id");
  if (!org) return { ok: false, message: "A warehouse booking belongs to a company account. Join or create one first." };

  const note = [String(form.get("source_label") ?? ""), String(form.get("transport") ?? ""), String(form.get("handling") ?? "")]
    .filter(Boolean)
    .join("\n");

  const { data, error } = await rpc(supabase, "wh_create_asn", {
    p_org: org,
    // null → the organisation's preferred warehouse (BRIEF §3b). The generated
    // type says string, so the null is cast deliberately.
    p_warehouse: null as unknown as string,
    p_expected_date: date,
    p_cartons: cartons,
    p_pallets: pallets,
    p_lines: [{ sku_id: sku, qty }],
    p_note: note,
  });
  if (error) {
    console.error("[inbound] wh_create_asn failed:", error.message);
    if (error.message.includes("UNKNOWN_SKU")) return { ok: false, message: "That product is not active in your warehouse account. Ask Support to set it up." };
    if (error.message.includes("INVALID_QTY")) return { ok: false, message: "Enter a quantity between 1 and 9,999,999." };
    return { ok: false, message: "We could not book the inbound. Nothing was booked — try again." };
  }
  revalidatePath("/warehouse");
  const code = data && typeof data === "object" && !Array.isArray(data) && typeof (data as { code?: unknown }).code === "string" ? (data as { code: string }).code : null;
  return { ok: true, message: code ? `Inbound ${code} booked. Put the ASN number on the paperwork.` : "Inbound booked. The ASN number appears under My stock." };
}
