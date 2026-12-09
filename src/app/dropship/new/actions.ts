"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";
import type { FormState } from "@/components/forms";

/**
 * BRIEF §3C create_dropship_product_request. WRITE — wired, not exercised.
 * Arguments are typed. Stock owner, store platform, store address and packing
 * have no parameter, so they travel in p_notes (decision in NIGHT-REPORT).
 */
export async function requestDropship(_prev: FormState, form: FormData): Promise<FormState> {
  const title = String(form.get("title") ?? "").trim().slice(0, 200);
  const link = String(form.get("link") ?? "").trim();
  const band = String(form.get("band") ?? "").trim();
  const countries = String(form.get("countries") ?? "")
    .split(/[,;\n]/)
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 30);
  const targetRaw = String(form.get("target") ?? "").replace(/[^\d.]/g, "");
  const target = targetRaw ? Math.round(Number.parseFloat(targetRaw) * 100) : undefined;
  const notes = [
    `Stock owner: ${form.get("kind") === "own" ? "my own stock (private dropshipping)" : "Octopus stock"}`,
    form.get("platform") && `Store platform: ${form.get("platform")}`,
    form.get("store") && `Store address: ${form.get("store")}`,
    form.get("packing") && `Packing and branding: ${form.get("packing")}`,
  ]
    .filter(Boolean)
    .join("\n");

  if (!title) return { ok: false, message: "Say which product you want us to carry." };
  if (countries.length === 0) return { ok: false, message: "Add at least one market you ship to." };

  const supabase = await createClient();
  const { error } = await rpc(supabase, "create_dropship_product_request", {
    p_title: title,
    p_ship_to_countries: countries,
    p_notes: notes,
    p_wants_brand: form.get("brand") === "yes",
    p_idem: String(form.get("idem") ?? "") || randomUUID(),
    ...(link ? { p_product_link: link } : {}),
    ...(band ? { p_monthly_volume_band: band } : {}),
    ...(target ? { p_target_landed_cents: target } : {}),
  });
  if (error) {
    console.error("[dropship-new] create_dropship_product_request failed:", error.message);
    return { ok: false, message: "We could not send the request. Nothing was sent — try again." };
  }
  revalidatePath("/requests");
  return { ok: true, message: "Request sent. It appears under Requests, and we reply with a landed price." };
}
