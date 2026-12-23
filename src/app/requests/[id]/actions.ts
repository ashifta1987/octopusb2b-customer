"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/forms";
import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";

/** The database function checks that the request belongs to the signed-in company. */
export async function replyToRequest(kind: "rfq" | "service", id: string, _prev: FormState, form: FormData): Promise<FormState> {
  const body = String(form.get("body") ?? "").trim();
  if (!body) return { ok: false, message: "Write a message first." };
  if (body.length > 4000) return { ok: false, message: "Keep your message under 4,000 characters." };
  const { user, supabase } = await getViewer();
  if (!user) return { ok: false, message: "Sign in again to send your message." };
  const { error } = await rpc(supabase, "post_request_message", { p_kind: kind, p_id: id, p_body: body });
  if (error) {
    console.error("[request] post_request_message failed:", error.message);
    return { ok: false, message: "Your message was not sent. Please try again." };
  }
  revalidatePath("/requests/[id]", "page");
  return { ok: true, message: "Message sent." };
}
