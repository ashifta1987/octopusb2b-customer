"use server";
import { shopperProducts } from "./review-actions";
import { suggestDesign } from "./hosted-actions";
import { readDraft, type Draft } from "@/lib/store-builder";
import { plain, validId } from "@/lib/studio-content";
import type { Promo } from "@/lib/studio-content";
import { themes, type Design } from "@/lib/store-design";

export async function preparePromotion(
  input: Draft,
  product: string,
  brief?: string,
): Promise<
  | { error: string }
  | { checkedAt: string }
  | {
      checkedAt: string;
      heading: string;
      style: Promo["style"];
      brand: Pick<Design, "accent" | "paper" | "frame" | "font">;
    }
> {
  if (!validId(product))
    return { error: "Choose a product from your store." } as const;
  const current = await shopperProducts(input);
  if ("error" in current) return current;
  const draft = readDraft(input);
  const item = current.products[draft.productIds.indexOf(product)];
  if (!item?.available || !item.image)
    return {
      error: "Select an available item with an approved photo.",
    } as const;
  if (brief === undefined) return { checkedAt: current.checkedAt } as const;
  if (!plain(brief, 130) || brief.trim().length < 3)
    return { error: "Describe the banner in 3–130 characters." } as const;
  const category = item.category.replace(/[<>\x00-\x1f]/g, " ").slice(0, 55);
  const r = await suggestDesign(
    draft.name,
    draft.country,
    "Homepage banner for " +
      category +
      ". Short editorial headline. No offers, links, prices or promises. Brand direction: " +
      brief.trim(),
  );
  if (!r.ok) return { error: r.message } as const;
  if (
    /https?:|www\.|[%$£€]|\b(sale|off|discount|buy|checkout|free|guaranteed|shipping|delivery|stock|order now|pay now)\b/i.test(
      r.headline,
    )
  )
    return {
      error: "Please try another direction without sales or delivery claims.",
    } as const;
  const { accent, paper, font, frame, preset } = r.design;
  const layout = themes.find((t) => t.id === preset)?.layout;
  const style =
    layout === "index" || layout === "rail"
      ? "ribbon"
      : font === "serif"
        ? "editorial"
        : "spotlight";
  return {
    checkedAt: current.checkedAt,
    heading: r.headline,
    style,
    brand: { accent, paper, font, frame },
  } as const;
}
