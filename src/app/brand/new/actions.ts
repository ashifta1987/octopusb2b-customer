"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { rpc } from "@/lib/rpc";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type ArtworkRoute = "send_ready" | "design_for_me" | "logo_only";

/**
 * Start a Make My Brand job — create_brand_project(p), payload per BRIEF §3b.
 * WRITE, wired, not exercised. Only the documented keys are sent.
 * Logos are uploaded by the browser to `brand-logos/<org_id>/…` first; every
 * path must start with the org id or the function raises BAD_LOGO_PATH, so
 * this action re-checks that before calling.
 */
export async function startBrandJob(input: {
  productId: string;
  productLink: string;
  brandName: string;
  artworkRoute: ArtworkRoute;
  logoPaths: string[];
  neededBy: string;
}): Promise<{ ok: boolean; message: string }> {
  const brand = input.brandName.trim();
  const link = input.productLink.trim();
  const product = UUID.test(input.productId) ? input.productId : "";
  if (!product && !link) return { ok: false, message: "Say which product to brand — a catalogue product or a link." };
  if (link && !/^https?:\/\//i.test(link)) return { ok: false, message: "The product link should start with https://." };
  if (!brand) return { ok: false, message: "Add the brand name." };
  if (brand.length > 120) return { ok: false, message: "Keep the brand name to 120 characters." };
  if (!["send_ready", "design_for_me", "logo_only"].includes(input.artworkRoute)) return { ok: false, message: "Choose how the artwork comes to us." };
  if (input.neededBy && input.neededBy < new Date().toISOString().slice(0, 10)) return { ok: false, message: "The needed-by date cannot be in the past." };

  const supabase = await createClient();
  const { data: org } = await rpc(supabase, "my_org_id");
  if (!org) return { ok: false, message: "A brand job belongs to a company account. Join or create one first." };
  if (input.logoPaths.some((p) => !p.startsWith(`${org}/`))) return { ok: false, message: "A logo upload went to the wrong place. Remove it and upload it again." };

  const p = {
    ...(product ? { product_id: product } : { product_link: link }),
    brand_name: brand,
    artwork_route: input.artworkRoute,
    logo_paths: input.logoPaths,
    ...(input.neededBy ? { needed_by: input.neededBy } : {}),
  };
  const { error } = await rpc(supabase, "create_brand_project", { p });
  if (error) {
    console.error("[brand-new] create_brand_project failed:", error.message);
    if (error.message.includes("BAD_LOGO_PATH")) return { ok: false, message: "A logo upload went to the wrong place. Remove it and upload it again." };
    return { ok: false, message: "We could not start the job. Nothing was sent — try again." };
  }
  revalidatePath("/brand");
  return { ok: true, message: "Brand job started. A brand quote appears under Quotes alongside the product quote." };
}
