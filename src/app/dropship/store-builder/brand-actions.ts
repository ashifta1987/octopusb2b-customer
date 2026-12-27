"use server";
import { getViewer } from "@/lib/viewer";
import { shopperProducts } from "./review-actions";
import { requestBrandConcept, uploadBrand } from "./content-actions";
import { readKit, usable, type Entry, type Kit } from "@/lib/brand-kit";
import { plain } from "@/lib/studio-content";
import type { Draft } from "@/lib/store-builder";

async function ready(draft: Draft) {
  const result = await shopperProducts(draft);
  return "error" in result ? result.error : null;
}
async function library(
  draft: Draft,
  op: "save" | "list",
  slot = 0,
  version = 0,
  kit: Kit | null = null,
  scope?: string,
) {
  const { user, orgIds, supabase } = await getViewer();
  if (!user || orgIds.length !== 1) throw Error();
  const owner = user.id + ":" + orgIds[0];
  if ((op === "save" && scope !== owner) || (await ready(draft))) throw Error();
  const client = supabase as unknown as {
    rpc: (
      name: string,
      args: object,
    ) => Promise<{ data: unknown; error: unknown }>;
  };
  const result = await client.rpc("ds_studio_brand_kit", {
    p_op: op,
    p_slot: slot,
    p_version: version,
    p_kit: kit,
  });
  if (result.error) throw Error();
  return { owner, data: result.data };
}
export async function loadKits(draft: Draft) {
  try {
    const { data, owner } = await library(draft, "list");
    if (!Array.isArray(data) || data.length > 6) throw Error();
    const entries: Entry[] = [];
    for (const row of data) {
      const recipe = readKit(row.recipe);
      if (
        !recipe ||
        !Number.isSafeInteger(row.slot) ||
        !Number.isSafeInteger(row.version)
      )
        throw Error();
      entries.push({ recipe, slot: row.slot, version: row.version });
    }
    return { entries, owner };
  } catch {
    return {
      error: "Check your saved draft, My Products and stock, then reload kits.",
    };
  }
}
export async function saveKit(
  draft: Draft,
  scope: string,
  slot: number,
  version: number,
  value: Kit,
) {
  const kit = readKit(value);
  if (
    !kit ||
    !usable(kit) ||
    !Number.isSafeInteger(slot) ||
    slot < 1 ||
    slot > 6 ||
    !Number.isSafeInteger(version) ||
    version < 0
  )
    return { error: "Check the kit name, colours and save slot." };
  try {
    const { data } = await library(draft, "save", slot, version, kit, scope);
    if ((data as { version: number })?.version !== version + 1) throw Error();
    return { saved: true };
  } catch {
    return {
      error:
        "Could not confirm the save. Reload kits and check for another edit.",
    };
  }
}
export async function makeKit(draft: Draft, brief: string) {
  if (
    !plain(brief, 150) ||
    brief.trim().length < 3 ||
    /@|https?:|www\.|\b(password|secret|api key)\b/i.test(brief)
  )
    return {
      error: "Enter a short direction without links or private details.",
    };
  const error = await ready(draft);
  if (error) return { error };
  const r = await requestBrandConcept(brief);
  if ("error" in r) return { error: r.error || "Generation unavailable." };
  const kit = readKit({ ...(r.kit as object), name: "AI concept" });
  if (!kit || (await ready(draft)))
    return {
      error: "Recheck the logo or refresh your selection before trying again.",
    };
  return { kit };
}
export async function attachLogo(draft: Draft, file: File) {
  const error = await ready(draft);
  if (error) return { error };
  if (
    !(file instanceof File) ||
    file.type !== "image/png" ||
    file.size > 800000
  )
    return { error: "The logo could not be attached." };
  const form = new FormData();
  form.set("kind", "logo");
  form.set("file", file);
  return uploadBrand(form);
}
