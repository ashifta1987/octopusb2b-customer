"use server";
import { loadKits } from "./brand-actions";
import { preparePromotion } from "./promotion-actions";
import { requestCampaign } from "./content-actions";
import {
  readCampaign,
  type Selection,
  type Campaign,
} from "@/lib/store-campaign";
import { photoAllowed } from "@/lib/store-marketing";
import { usable } from "@/lib/brand-kit";
import type { Draft } from "@/lib/store-builder";
import type { HostedItem } from "@/lib/hosted-store";
export async function prepareCampaign(
  draft: Draft,
  product: string,
  seen: Pick<HostedItem, "image" | "title" | "priceCents">,
  selection: Selection,
  brief?: string,
): Promise<{ error: string } | { checkedAt: string; campaign?: Campaign }> {
  if (!seen?.image || !photoAllowed(seen.image) || !selection)
    return { error: "Choose a saved kit and an approved dropshipping photo." };
  async function check() {
    const [library, listing] = await Promise.all([
      loadKits(draft),
      preparePromotion(draft, product, undefined, seen),
    ]);
    if ("error" in listing) return listing;
    const match = library.entries?.find(
      (e) => e.slot === selection.slot && e.version === selection.version,
    );
    if (!match || !usable(match.recipe) || library.owner !== selection.owner)
      return { error: "This kit or account changed. Reload the saved kits." };
    return { checkedAt: listing.checkedAt };
  }
  const current = await check();
  if ("error" in current || brief === undefined) return current;
  const r = await requestCampaign(
    product,
    selection.slot,
    selection.version,
    brief,
  );
  if ("error" in r) return { error: r.error || "Campaign unavailable." };
  const campaign = readCampaign(r.campaign);
  if (!campaign)
    return { error: "Try a shorter brief without offers or delivery claims." };
  const after = await check();
  if ("error" in after) return after;
  return { ...after, campaign };
}
