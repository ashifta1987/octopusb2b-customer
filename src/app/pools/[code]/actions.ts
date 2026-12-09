"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

/** BRIEF §3C join_pool. WRITE — wired, not exercised. Places a wallet hold for the deposit. */
export async function joinPool(_prev: FormState, form: FormData): Promise<FormState> {
  const pool = String(form.get("pool_id") ?? "");
  const code = String(form.get("code") ?? "");
  const qty = Number.parseInt(String(form.get("qty") ?? "").replace(/[^\d]/g, ""), 10);
  const min = Number(form.get("min") ?? 1);
  if (!pool) return { ok: false, message: "Pool not found. Refresh the page." };
  if (!(qty >= 1)) return { ok: false, message: "Enter a quantity." };
  if (qty < min) return { ok: false, message: `The smallest commitment in this pool is ${min.toLocaleString()}.` };
  if (form.get("agree") !== "yes") return { ok: false, message: "Tick the box to confirm the hold on your wallet." };

  const supabase = await createClient();
  const { error } = await rpc(supabase, "join_pool", { p_pool: pool, p_qty: qty });
  if (error) {
    console.error("[pool] join_pool failed:", error.message);
    return {
      ok: false,
      message: "We could not add your commitment. Check your wallet has credit for the deposit, then try again.",
    };
  }
  revalidatePath(`/pools/${encodeURIComponent(code)}`);
  revalidatePath("/pools");
  return { ok: true, message: "You are in. The deposit is held on your wallet until the pool fills." };
}
