"use server";

import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";

export type ActionState = { ok: boolean; message: string } | null;

/**
 * Add a sourcing product to the multi-product quote list (BRIEF §3C:
 * quote_list_add). WRITE — wired but not exercised during the overnight build.
 */
export async function addToQuoteList(_prev: ActionState, form: FormData): Promise<ActionState> {
  const productId = String(form.get("product_id") ?? "");
  const raw=String(form.get("qty")??"").trim();
  const qty=/^\d{1,9}$/.test(raw)?Number(raw):0;
  if (!productId) return { ok: false, message: "This product could not be identified. Refresh and try again." };
  if (!Number.isFinite(qty) || qty < 1) return { ok: false, message: "Enter a quantity of at least 1." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in to build a quote list." };

  const { error } = await rpc(supabase, "quote_list_add", { p_product: productId, p_quantity: qty });
  if (error) {
    console.error("[product] quote_list_add failed:", error.message);
    return {
      ok: false,
      message: "We could not add this to your quote list. If you have not joined a company yet, do that first.",
    };
  }
  return { ok: true, message: "Added to your quote list." };
}
