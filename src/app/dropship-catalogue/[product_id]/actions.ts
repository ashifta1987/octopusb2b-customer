"use server";

import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";

export type ActionState = { ok: boolean; message: string } | null;

/**
 * Add a dropship product to the merchant's import list, the first step of
 * pushing it to their store (BRIEF §3C: ds_import_add).
 * WRITE — wired but not exercised during the overnight build.
 */
export async function pushToStore(_prev: ActionState, form: FormData): Promise<ActionState> {
  const productId = String(form.get("product_id") ?? "");
  if (!productId) return { ok: false, message: "This product could not be identified. Refresh and try again." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in to push products to your store." };

  const { error } = await rpc(supabase, "ds_import_add", { p_product_ids: [productId] });
  if (error) {
    console.error("[dropship-product] ds_import_add failed:", error.message);
    return {
      ok: false,
      message: "We could not add this to your import list. Open your dropship account from the dropship catalogue first, then try again.",
    };
  }
  return { ok: true, message: "Added to your import list. It is not in your store yet — set a price and push it from My dropship store." };
}
