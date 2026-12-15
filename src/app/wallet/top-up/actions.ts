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
export type TopupState = { ok: boolean; message: string; bank?:{account:string;swift:string;holder:string;bank:string}; amount?:string; topupId?: string; reference?: string } | null;

export async function requestTopup(_prev: TopupState, form: FormData): Promise<TopupState> {
  const raw = String(form.get("amount") ?? "").trim();
  if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(raw))return {ok:false,message:"Enter a USD amount with up to two decimal places."};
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

  const {data:bank,error:bankError}=await supabase.rpc("wallet_topup_destination" as never);
  if(bankError||!bank)return {ok:false,message:"USD top-ups require a verified company, authorised access and an active receiving account. Contact support if you need help."};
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
        message: "Bank transfer requests are paused. Contact support.",
      };
    }
    if (error.message.includes("NO_ORG")) {
      return {
        ok: false,
        message: "Your account is still being set up. Reload the page and try again.",
      };
    }
    return { ok: false, message: "We could not record your top-up request. Nothing was charged — try again." };
  }
  revalidatePath("/wallet");
  return {
    ok: true,
    bank:bank as NonNullable<TopupState>["bank"],amount:(amountMinor/100).toFixed(2),
    topupId: data ?? undefined,
    reference,
    message: "Top-up request recorded. Your wallet is credited once finance confirms the transfer has arrived.",
  };
}
