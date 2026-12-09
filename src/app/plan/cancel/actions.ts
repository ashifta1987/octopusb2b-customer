"use server";
import { openRequest } from "@/lib/requests";
import type { FormState } from "@/components/forms";

export async function requestPlanChange(_prev: FormState, form: FormData) {
  const what = String(form.get("what") ?? "cancel");
  const label = what === "pause" ? "Pause" : "Cancel";
  return openRequest(
    {
      subject: `${label} plan`,
      category: "payment",
      intro: `The customer asks to ${label.toLowerCase()} their plan.`,
    },
    form,
  );
}
