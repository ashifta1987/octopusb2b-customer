"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import { TOPUP_METHODS, TOPUP_MIN_MINOR } from "@/lib/topup";

/*
 * Top up — BRIEF §3C request_topup. WRITE.
 * p_amount is in minor units (cents); see src/lib/topup.ts for what was
 * confirmed against the function source.
 */
export type TopupState = { ok: boolean; message: string; topupId?: string; reference?: string } | null;

export async function requestTopup(_prev: TopupState, form: FormData): Promise<TopupState> {
  const raw = String(form.get("amount") ?? "").replace(/[^\d.]/g, "");
  const amountMinor = Math.round(Number.parseFloat(raw) * 100);
  const method = String(form.get("method") ?? "");
  const reference = String(form.get("reference") ?? "").trim().slice(0, 64);

  if (!Number.isFinite(amountMinor) || amountMinor < TOPUP_MIN_MINOR) {
    return { ok: false, message: "Enter an amount of at least 1.00." };
  }
  if (method !== TOPUP_METHODS.bank_transfer) {
    return { ok: false, message: "Only bank transfer is available for top-ups right now." };
  }
  if (!reference) return { ok: false, message: "A payment reference is needed so finance can match your transfer." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in to top up." };

  const { data, error } = await rpc(supabase, "request_topup", {
    p_amount: amountMinor,
    p_method: method,
    p_reference: reference,
  });
  if (error) {
    console.error("[topup] request_topup failed:", error.message);
    if (error.message.includes("WALLET_DISABLED")) {
      return {
        ok: false,
        message: "Your company's wallet is switched off, so it cannot take a top-up. Nothing was sent — contact Support.",
      };
    }
    if (error.message.includes("NO_ORG")) {
      return {
        ok: false,
        message: "A wallet belongs to a company account. Join or create a company first, then top up.",
      };
    }
    return { ok: false, message: "We could not record your top-up request. Nothing was charged — try again." };
  }
  revalidatePath("/wallet");
  return {
    ok: true,
    topupId: data ?? undefined,
    reference,
    message: "Top-up request recorded. Your wallet is credited once finance confirms the transfer has arrived.",
  };
}
