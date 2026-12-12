"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

export async function joinPool(_prev: FormState, form: FormData): Promise<FormState> {
  const pool = String(form.get("pool_id") ?? "");
  const code = String(form.get("code") ?? "");
  const rawQty = String(form.get("qty") ?? "").trim();
  const qty = Number(rawQty);
  const variant = String(form.get("variant") ?? "").trim();
  if (!variant || variant.length > 120) return { ok: false, message: "Enter a product variant of up to 120 characters." };
  if (!/^[0-9]+$/.test(rawQty) || qty < 1 || qty > 2147483647) {
    return { ok: false, message: "Enter a positive whole number without punctuation." };
  }
  const min = Number(form.get("min") ?? 1);
  if (!pool) return { ok: false, message: "Pool not found. Refresh the page." };
  if (qty < min) return { ok: false, message: `The smallest commitment in this pool is ${min.toLocaleString()}.` };
  if (form.get("agree") !== "pay-deposit-now") return { ok: false, message: "Tick the box to authorize the wallet deposit now." };

  const supabase = await createClient();
  const { error } = await rpc(supabase, "join_pool", { p_pool: pool, p_qty: qty, p_variant: variant, p_pay_source: "wallet" });
  if (error) {
    console.error("[pool] join_pool failed:", error.message);
    return {
      ok: false,
      message: "We could not add your commitment. Check your wallet has credit for the deposit, then try again.",
    };
  }
  revalidatePath(`/pools/${encodeURIComponent(code)}`);
  revalidatePath("/pools");
  revalidatePath("/wallet");
  return { ok: true, message: "You are in. Check your wallet for the deposit transaction." };
}
