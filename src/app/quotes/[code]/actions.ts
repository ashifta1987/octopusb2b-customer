"use server";

import { currentTerms, stagingAcceptance } from "./acceptance";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";

export type ActionState = { ok: boolean; message: string } | null;

/**
 * Decline a quote (BRIEF-adjacent: reject_quote is the only customer quote
 * decision function in the schema). WRITE — wired, not exercised overnight.
 */
export async function declineQuote(_prev: ActionState, form: FormData): Promise<ActionState> {
  const quoteId = String(form.get("quote_id") ?? "");
  const code = String(form.get("code") ?? "");
  const reason = String(form.get("reason") ?? "").trim().slice(0, 500);
  if (!quoteId) return { ok: false, message: "This quote could not be identified. Refresh and try again." };
  if (form.get("confirm") !== "yes") return { ok: false, message: "Tick the box to confirm you want to decline." };

  const supabase = await createClient();
  const { error } = await rpc(supabase, "reject_quote", { p_quote: quoteId, ...(reason ? { p_reason: reason } : {}) });
  if (error) {
    console.error("[quote] reject_quote failed:", error.message);
    return { ok: false, message: "We could not decline this quote just now. Try again, or tell us through Support." };
  }
  revalidatePath(`/quotes/${encodeURIComponent(code)}`);
  revalidatePath("/quotes");
  return { ok: true, message: "Quote declined. The RFQ closes and the factory is released." };
}

export async function acceptQuote(_prev: ActionState, form: FormData): Promise<ActionState> {
  const id = String(form.get("quote_id") ?? "");
  if (!stagingAcceptance() || form.get("confirm") !== "yes" ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
    return { ok: false, message: "Review the quote and confirm acceptance in staging." };
  }
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { ok: false, message: "Sign in again before accepting." };
  const terms = await currentTerms(sb);
  if (!terms || terms.id !== form.get("terms")) {
    return { ok: false, message: "Refresh and review the current terms." };
  }
  const { data, error } = await rpc(sb, "approve_quote", { p_quote: id, p_terms_version: terms.id });
  if (error || !data || typeof data !== "object" || !("order_code" in data) || typeof data.order_code !== "string") {
    return { ok: false, message: "Acceptance could not be confirmed. Check Orders and refresh the quote before retrying." };
  }
  revalidatePath("/quotes/[code]", "page");
  revalidatePath("/quotes");
  revalidatePath("/orders");
  return { ok: true, message: "Order " + data.order_code + " created. View Orders for payment details." };
}
