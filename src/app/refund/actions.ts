"use server";
import { openRequest } from "@/lib/requests";
import type { FormState } from "@/components/forms";

export async function requestRefund(_prev: FormState, form: FormData) {
  const ref = String(form.get("reference") ?? "").trim().slice(0, 100);
  return openRequest(
    {
      subject: ref ? `Refund request · ${ref}` : "Refund request",
      category: "payment",
      priority: "high",
      intro: ref ? `The customer asks for a refund against ${ref}.` : "The customer asks for a refund.",
    },
    form,
  );
}
