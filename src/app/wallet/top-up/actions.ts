"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import { TOPUP_AMOUNT_UNIT, TOPUP_METHODS } from "@/lib/topup";

/*
 * Top up — BRIEF §3C request_topup. WRITE. Wired, NOT exercised.
 *
 * ⚠ Two things are unconfirmed and both move money, so the action is OFF
 * until they are checked against the function body with Ashif watching:
 *
 *   1. The unit of `p_amount`. request_topup takes `p_amount: number`, while
 *      the sibling submit_bank_transfer takes `p_amount_cents` and
 *      wallet_topups stores `amount_cents`. It may be major units (dollars)
 *      or minor units (cents). A wrong guess is a 100× error.
 *   2. The accepted `p_method` values (wallet_topups.method is free text).
 *
 * Set TOPUP_AMOUNT_UNIT and confirm TOPUP_METHODS in src/lib/topup.ts, then
 * the form goes live.
 *
 * confirm_topup is deliberately NOT called from the customer app: it marks a
 * top-up as received (p_provider_event looks like a payment-provider
 * callback). Wiring it to a customer button could let a buyer credit their
 * own wallet without paying, unless the function itself refuses — unchecked.
 */
export type TopupState = { ok: boolean; message: string; topupId?: string; reference?: string } | null;

export async function requestTopup(_prev: TopupState, form: FormData): Promise<TopupState> {
  const raw = String(form.get("amount") ?? "").replace(/[^\d.]/g, "");
  const amountMinor = Math.round(Number.parseFloat(raw) * 100);
  const method = String(form.get("method") ?? "");
  const reference = String(form.get("reference") ?? "").trim().slice(0, 64);

  if (!Number.isFinite(amountMinor) || amountMinor < 100) {
    return { ok: false, message: "Enter an amount of at least US$ 1.00." };
  }
  if (method !== TOPUP_METHODS.bank_transfer) {
    return { ok: false, message: "Only bank transfer is available for top-ups right now." };
  }
  if (!reference) return { ok: false, message: "A payment reference is needed so finance can match your transfer." };

  if (TOPUP_AMOUNT_UNIT === null) {
    // Safety stop: see the header comment. No request is sent.
    return {
      ok: false,
      message: "Online top-up requests are not switched on yet. Nothing was sent — contact Support to top up.",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in to top up." };

  const { data, error } = await rpc(supabase, "request_topup", {
    p_amount: TOPUP_AMOUNT_UNIT === "minor" ? amountMinor : amountMinor / 100,
    p_method: method,
    p_reference: reference,
  });
  if (error) {
    console.error("[topup] request_topup failed:", error.message);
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
