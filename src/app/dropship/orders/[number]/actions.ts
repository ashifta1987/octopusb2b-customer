"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

/** BRIEF §3C ds_order_cancel. WRITE — wired, not exercised. */
export async function cancelDropshipOrder(_prev: FormState, form: FormData): Promise<FormState> {
  const id = String(form.get("id") ?? "");
  const number = String(form.get("number") ?? "");
  const reason = String(form.get("reason") ?? "").trim().slice(0, 500);
  if (!id) return { ok: false, message: "Order not found. Refresh the page." };
  if (form.get("confirm") !== "yes") return { ok: false, message: "Tick the box to confirm the cancellation." };

  const supabase = await createClient();
  const { error } = await rpc(supabase, "ds_order_cancel", { p_id: id, ...(reason ? { p_reason: reason } : {}) });
  if (error) {
    console.error("[dropship-order] ds_order_cancel failed:", error.message);
    return { ok: false, message: "This order could not be cancelled. It may already be in the warehouse — ask Support." };
  }
  revalidatePath(`/dropship/orders/${encodeURIComponent(number)}`);
  return { ok: true, message: "Order cancelled. Any amount taken from your wallet is returned to it." };
}
