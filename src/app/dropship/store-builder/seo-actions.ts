"use server";
import { requestSearchText } from "./content-actions";
import { hostedStoreStatus } from "./hosted-actions";
import { preparePromotion } from "./promotion-actions";
import { readPublicStore } from "@/lib/hosted-store-server";
import {
  readSuggestion,
  storeRoot,
  searchUrls,
  snippet,
  type Suggestion,
} from "@/lib/store-seo";
import { photoAllowed } from "@/lib/store-marketing";
import type { Draft } from "@/lib/store-builder";
import type { HostedItem } from "@/lib/hosted-store";
export async function visibility(projectId?:string): Promise<
  | { error: string }
  | {
      root: string;
      urls: string[];
      enabled: boolean;
      count: number;
      title: string;
      description: string;
    }
> {
  try {
    const status = projectId
      ? {ok:true,handle:(await (await import("../stores/actions")).websites())?.[projectId]?.handle}
      : await hostedStoreStatus();
    if (!status.ok) return { error: "Could not verify your published site." };
    if (!status.handle)
      return {
        error:
          "No published store yet. Only your private preview is available.",
      };
    const shop = await readPublicStore(status.handle);
    if (!shop)
      return {
        error: "Public catalogue unavailable. Check My Products and stock.",
      };
    const urls = searchUrls(status.handle, shop);
    return {
      root: storeRoot(status.handle),
      urls,
      enabled: urls.length > 0,
      count: shop.products.length,
      ...snippet(shop.name, shop.headline, shop.studio),
    };
  } catch {
    return { error: "Could not verify visibility. Please retry." };
  }
}
export async function seoIdeas(
  draft: Draft,
  id: string,
  seen: Pick<HostedItem, "title" | "image" | "priceCents">,
): Promise<{ error: string } | { suggestion: Suggestion }> {
  if (!seen?.image || !photoAllowed(seen.image))
    return { error: "Select an approved dropshipping photo." };
  const check = () => preparePromotion(draft, id, undefined, seen);
  const fresh = await check();
  if ("error" in fresh) return fresh;
  const r = await requestSearchText(id);
  if ("error" in r) return { error: r.error || "Suggestion unavailable." };
  const suggestion = readSuggestion(r.seo);
  if (!suggestion)
    return { error: "The suggestion needs review. Use your own search text." };
  const after = await check();
  if ("error" in after) return after;
  return { suggestion };
}

