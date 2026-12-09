"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

/**
 * Some things a customer can ask for have no customer-callable function, so
 * the honest implementation is a request that reaches a person:
 *
 *   refund          issue_payment_refund() raises FORBIDDEN unless the caller
 *                   is staff with finance rights — read from its own body, not
 *                   assumed. A customer cannot issue their own refund.
 *   cancel a plan   no cancel-subscription function exists at all.
 *   cancel an order no cancel exists for the orders table. Dropship store
 *                   orders are different: ds_order_cancel() does it directly
 *                   and the dropship order page already calls it.
 *
 * Each of these opens a ticket, so the customer gets a reference and a reply
 * in Support rather than a button that looks like it did something.
 */
export async function openRequest(
  { subject, category, priority = "normal", intro }: {
    subject: string;
    category: string;
    priority?: string;
    intro: string;
  },
  form: FormData,
): Promise<FormState> {
  const reason = String(form.get("reason") ?? "").trim().slice(0, 4000);
  if (reason.length < 10) {
    return { ok: false, message: "Tell us a little more — at least a sentence." };
  }

  const supabase = await createClient();
  const { error } = await rpc(supabase, "create_ticket", {
    p_subject: subject.slice(0, 200),
    p_body: `${intro}\n\n${reason}`,
    p_category: category,
    p_priority: priority,
  });
  if (error) {
    console.error("[request] create_ticket failed:", error.message);
    return { ok: false, message: "We could not send that. Nothing was submitted — please try again." };
  }
  revalidatePath("/support");
  redirect("/support");
}
