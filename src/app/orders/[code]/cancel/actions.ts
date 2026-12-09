"use server";
import { openRequest } from "@/lib/requests";
import type { FormState } from "@/components/forms";

export async function requestOrderCancellation(code: string, _prev: FormState, form: FormData) {
  return openRequest(
    {
      subject: `Cancel order ${code}`,
      category: "order",
      priority: "high",
      intro: `The customer asks to cancel order ${code}.`,
    },
    form,
  );
}
