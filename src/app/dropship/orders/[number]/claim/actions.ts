"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

/**
 * ds10_claim_open(p_so, p_kind, p_choice, p_message, p_photos).
 *
 * The function enforces the real rules and we let it: a parcel counts as lost
 * only after the configured days without tracking movement, damaged needs at
 * least one photo, the claim window closes a set number of days after
 * delivery, and only one claim can be open at a time. It raises a labelled
 * code for each, which is shown rather than a raw database error.
 *
 * Photos are not uploaded from this page yet: ds10_claim_open requires each
 * one to already exist in the ds-claims bucket under
 * <org_id>/<store_order_id>/<uuid>.<ext>, so a damaged claim is sent without
 * them and support asks for the pictures in the ticket.
 */
const REASONS: Record<string, string> = {
  INVALID_INPUT: "Check what you chose and that your description is at least a sentence",
  ORDER_CANCELLED: "This order is already cancelled",
  NOT_SHIPPED: "A claim opens once the parcel has shipped",
  DELIVERED: "The carrier shows this parcel as delivered — if it arrived damaged, choose damaged",
  TOO_EARLY: "It is too early to call this parcel lost",
  TOO_LATE: "The claim window for this delivery has closed",
  ALREADY_OPEN: "A claim for this order is already open",
  PHOTO_REQUIRED: "A damaged claim needs a photo — send it to Support instead for now",
};

export async function openClaim(storeOrderId: string, number: string, _prev: FormState, form: FormData): Promise<FormState> {
  const kind = String(form.get("kind") ?? "");
  const choice = String(form.get("choice") ?? "");
  const message = String(form.get("message") ?? "").trim().slice(0, 2000);

  if (!["lost", "damaged"].includes(kind)) return { ok: false, message: "Choose lost or damaged." };
  if (!["reship", "refund"].includes(choice)) return { ok: false, message: "Choose a reship or a refund to your wallet." };
  if (message.length < 10) return { ok: false, message: "Describe what happened — at least a sentence." };

  const supabase = await createClient();
  const { error } = await rpc(supabase, "ds10_claim_open", {
    p_so: storeOrderId,
    p_kind: kind,
    p_choice: choice,
    p_message: message,
    p_photos: [],
  });

  if (error) {
    console.error("[claim] ds10_claim_open failed:", error.message);
    const code = Object.keys(REASONS).find((c) => error.message.includes(c));
    return {
      ok: false,
      message: code
        ? `${REASONS[code]}.`
        : "The claim could not be opened. Nothing was sent — open a ticket in Support and we will take it from there.",
    };
  }

  revalidatePath(`/dropship/orders/${encodeURIComponent(number)}`);
  revalidatePath("/support");
  return { ok: true, message: "Claim sent. Support replies in your tickets; the money stays with Octopus until it is decided." };
}
