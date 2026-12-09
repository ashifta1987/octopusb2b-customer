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
  const { data, error } = await rpc(supabase, "ds_order_cancel", { p_id: id, ...(reason ? { p_reason: reason } : {}) });

  // BRIEF §3d: which statuses allow cancel is not knowable yet, so the button is
  // always offered and ds_order_cancel decides. Its refusal is surfaced — but
  // only as a deliberate business code (e.g. ORDER_NOT_CANCELLABLE) or a
  // message the function returns in its Json, never a raw database error.
  if (error) {
    console.error("[dropship-order] ds_order_cancel failed:", error.message);
    const code = error.message.match(/\b[A-Z][A-Z0-9_]{3,}\b/)?.[0];
    return {
      ok: false,
      message: code
        ? `The order could not be cancelled: ${humaniseCode(code)}.`
        : "This order could not be cancelled. It may already be with the warehouse — ask Support.",
    };
  }
  const refusal = refusalFrom(data);
  if (refusal) return { ok: false, message: `The order could not be cancelled: ${refusal}` };

  revalidatePath(`/dropship/orders/${encodeURIComponent(number)}`);
  return { ok: true, message: "Order cancelled. Any amount taken from your wallet is returned to it." };
}

function humaniseCode(code: string) {
  const t = code.toLowerCase().replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** ds_order_cancel returns Json; if it says no without raising, show its reason. */
function refusalFrom(data: unknown): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const o = data as Record<string, unknown>;
  if (o.ok === false || typeof o.error === "string") {
    const msg = [o.message, o.error, o.reason].find((v) => typeof v === "string" && v.trim()) as string | undefined;
    if (!msg) return "the warehouse refused it.";
    return /^[A-Z][A-Z0-9_]+$/.test(msg) ? `${humaniseCode(msg)}.` : msg.slice(0, 200);
  }
  return null;
}
