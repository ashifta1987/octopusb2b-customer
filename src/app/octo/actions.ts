"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

/** start_assistant_session — WRITE (creates a session). Only on "New chat". Not exercised. */
export async function newChat(): Promise<void> {
  const supabase = await createClient();
  const { data, error } = await rpc(supabase, "start_assistant_session", { p_channel: "drawer", p_page: "/octo" });
  if (error || !data) {
    console.error("[octo] start_assistant_session failed:", error?.message);
    redirect("/octo?error=1");
  }
  redirect(`/octo?s=${data}`);
}

/** assistant_feedback_set — WRITE. Not exercised. */
export async function giveFeedback(_prev: FormState, form: FormData): Promise<FormState> {
  const message = String(form.get("message_id") ?? "");
  const up = form.get("thumbs") === "up";
  if (!message) return { ok: false, message: "Message not found." };
  const supabase = await createClient();
  const { error } = await rpc(supabase, "assistant_feedback_set", { p_message: message, p_thumbs_up: up });
  if (error) {
    console.error("[octo] assistant_feedback_set failed:", error.message);
    return { ok: false, message: "Feedback did not save." };
  }
  return { ok: true, message: "Thanks." };
}

/** set_assistant_opt_out — WRITE. Not exercised. */
export async function setOptOut(form: FormData): Promise<void> {
  const supabase = await createClient();
  const { error } = await rpc(supabase, "set_assistant_opt_out", { p_opt_out: form.get("opt_out") === "yes" });
  if (error) console.error("[octo] set_assistant_opt_out failed:", error.message);
  revalidatePath("/octo");
}
