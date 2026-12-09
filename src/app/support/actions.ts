"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

/**
 * Open a ticket — BRIEF §3C create_ticket. WRITE, wired, not exercised.
 * p_category values are not enumerated in the schema; the form offers
 * guessed values (listed in NIGHT-REPORT).
 */
export async function openTicket(_prev: FormState, form: FormData): Promise<FormState> {
  const subject = String(form.get("subject") ?? "").trim().slice(0, 200);
  const body = String(form.get("body") ?? "").trim().slice(0, 8000);
  const category = String(form.get("category") ?? "general");
  if (!subject) return { ok: false, message: "Give the ticket a short subject." };
  if (!body) return { ok: false, message: "Tell us what happened." };

  const supabase = await createClient();
  const { error } = await rpc(supabase, "create_ticket", { p_subject: subject, p_body: body, p_category: category });
  if (error) {
    console.error("[support] create_ticket failed:", error.message);
    return { ok: false, message: "We could not open the ticket. Nothing was sent — try again." };
  }
  revalidatePath("/support");
  redirect("/support");
}
