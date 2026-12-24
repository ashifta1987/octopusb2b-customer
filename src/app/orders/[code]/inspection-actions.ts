"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/forms";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";

export async function reportDefect(order: string, _prev: FormState, form: FormData): Promise<FormState> {
  const summary = String(form.get("summary") ?? "").trim();
  if (summary.length < 3 || summary.length > 2000) return { ok: false, message: "Describe the problem in 3 to 2,000 characters." };
  const { user, supabase } = await getViewer();
  if (!user) return { ok: false, message: "Sign in again to report the problem." };
  const { error } = await rpc(supabase, "raise_order_inspection_defect", { p_order: order, p_summary: summary });
  if (error) {
    console.error("[inspection] raise defect failed:", error.message);
    return {
      ok: false,
      message: error.message.includes("DEFECT_ALREADY_OPEN") ? "A problem is already open on this order."
        : /INSPECTION_WINDOW_(NOT_OPEN|CLOSED)/.test(error.message) ? "The inspection period has ended. Contact Support about this order."
        : "Your report was not sent. Please try again.",
    };
  }
  revalidatePath("/orders/[code]", "page");
  return { ok: true, message: "Problem reported. The balance due date is paused." };
}

export async function confirmGoods(order: string, _prev: FormState, form: FormData): Promise<FormState> {
  if (form.get("confirm") !== "yes") return { ok: false, message: "Tick the box to confirm." };
  const { user, supabase } = await getViewer();
  if (!user) return { ok: false, message: "Sign in again to confirm." };
  const { error } = await rpc(supabase, "confirm_order_conformity", { p_order: order });
  if (error) {
    console.error("[inspection] confirm conformity failed:", error.message);
    return { ok: false, message: "We could not save your confirmation. Please try again." };
  }
  revalidatePath("/orders/[code]", "page");
  return { ok: true, message: "Confirmation saved." };
}
