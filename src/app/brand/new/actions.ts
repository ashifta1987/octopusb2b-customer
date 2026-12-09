"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import { GUARDED_MESSAGE, GUESSED_PAYLOAD_WRITES } from "@/lib/guarded";
import type { FormState } from "@/components/forms";

/**
 * Start a Make My Brand job — create_brand_project(p Json). WRITE, SHIPPED OFF.
 * The payload keys are guessed from brand_projects column names (G10 in
 * NIGHT-REPORT): product_id, product_link, quantity, brand_name, method,
 * packaging, colours, note.
 */
export async function startBrandJob(_prev: FormState, form: FormData): Promise<FormState> {
  const productId = String(form.get("product_id") ?? "").trim();
  const link = String(form.get("product_link") ?? "").trim();
  const qty = Number.parseInt(String(form.get("quantity") ?? "").replace(/[^\d]/g, ""), 10);
  const places = form.getAll("places").map(String);
  if (!productId && !link) return { ok: false, message: "Say which product to brand." };
  if (!(qty >= 1)) return { ok: false, message: "Enter the run quantity." };
  if (places.length === 0) return { ok: false, message: "Tick at least one place your brand goes." };

  if (!GUESSED_PAYLOAD_WRITES.create_brand_project) return { ok: false, message: GUARDED_MESSAGE };

  const payload = {
    ...(productId ? { product_id: productId } : {}),
    ...(link ? { product_link: link } : {}),
    quantity: qty,
    brand_name: String(form.get("brand_name") ?? "").trim() || null,
    packaging: places.join(", "),
    colours: String(form.get("colours") ?? "").trim() || null,
    note:
      [
        String(form.get("note") ?? "").trim(),
        form.get("languages") ? `Manual languages: ${String(form.get("languages")).trim()}` : "",
      ]
        .filter(Boolean)
        .join("\n") || null,
  };

  const supabase = await createClient();
  const { error } = await rpc(supabase, "create_brand_project", { p: payload });
  if (error) {
    console.error("[brand-new] create_brand_project failed:", error.message);
    return { ok: false, message: "We could not start the job. Nothing was sent — try again." };
  }
  revalidatePath("/brand");
  return { ok: true, message: "Brand job started. A brand quote appears under Quotes alongside the product quote." };
}
