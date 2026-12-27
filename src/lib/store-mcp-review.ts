import {
  readDraft,
  type Draft,
  type Shipping,
  type StoreProduct,
} from "./store-builder.ts";
import { revise, guide, lookFor, previewOf } from "./store-conversation.ts";
import {
  appearance,
  instruction,
  parseOptions,
  type PreviewOptions,
} from "./store-mcp-proposal.ts";
import { productId } from "./store-mcp.ts";
import { money } from "./hosted-store.ts";
import { themes } from "./store-design.ts";

export type AccountReview = {
  owner: string;
  revision: number;
  draft: Draft;
  item: StoreProduct;
  delivery: Shipping;
  stock: number;
  options: PreviewOptions;
};
export type Refinement = { message: string; guided: boolean; plan: unknown };
export type Approval = {
  approved: true;
  expected: string;
  proposal: string;
  options: PreviewOptions;
  turns: Refinement[];
  revision: number;
};
export function snapshot(r: AccountReview) {
  return JSON.stringify([
    r.owner,
    r.revision,
    r.stock,
    r.item,
    r.delivery,
    r.options,
    readDraft(r.draft),
  ]);
}
export function rebuild(r: AccountReview, turns: Refinement[] = []) {
  const { item, delivery, draft: base } = r;
  const opt = parseOptions(r.options);
  if (
    !opt ||
    !Array.isArray(turns) ||
    turns.length > 11 ||
    !r.owner ||
    !Number.isSafeInteger(r.revision) ||
    r.revision < 1 ||
    !Number.isSafeInteger(r.stock) ||
    r.stock < 1 ||
    !Number.isSafeInteger(delivery.cents) ||
    delivery.cents <= 0 ||
    base.country !== "GB" ||
    base.productIds.length !== 1 ||
    base.productIds[0] !== productId ||
    item.id !== productId ||
    !base.prices[productId] ||
    !item.image ||
    item.minQty !== 1
  )
    throw Error(
      "Recheck the saved selection, price and UK delivery before reviewing.",
    );
  const common = {
    base,
    products: [item],
    shipping: new Map([[item.id, delivery]]),
  };
  let result = revise({
    ...common,
    current: base,
    plan: appearance(opt),
    message: instruction(opt),
    guided: false,
  });
  for (const turn of turns) {
    if (
      !turn ||
      typeof turn.guided !== "boolean" ||
      typeof turn.message !== "string" ||
      turn.message.length > 360
    )
      throw Error("Invalid refinement.");
    const current = result.draft;
    result = revise({
      ...common,
      current,
      message: turn.message,
      guided: turn.guided,
      plan: turn.guided ? guide(turn.message, current) : turn.plan,
    });
  }
  const store = previewOf(result.draft, [item]);
  if (!store || store.checkoutEnabled !== false)
    throw Error("Check the proposed catalogue.");
  return result;
}
// Never accept a client draft as the payload to persist. Recreate and compare every turn.
export function approvedDraft(r: AccountReview, a: Approval) {
  if (
    a?.approved !== true ||
    !Array.isArray(a.turns) ||
    a.revision !== r.revision ||
    a.expected !== snapshot(r) ||
    JSON.stringify(parseOptions(a.options)) !== JSON.stringify(r.options)
  )
    throw Error("The account, selection, delivery quote or draft changed.");
  const { draft } = rebuild(r, a.turns);
  if (
    a.proposal !== JSON.stringify(readDraft(draft)) ||
    !differences(r.draft, draft).length
  )
    throw Error("Review the updated proposal.");
  return draft;
}

export function differences(base: Draft, next: Draft) {
  const rows: { label: string; before: string; after: string }[] = [];
  function compare(label: string, a: string, b: string) {
    if (a !== b) rows.push({ label, before: a || "None", after: b || "None" });
  }
  const theme = (d: Draft) =>
    themes.find((t) => t.id === lookFor(d).preset)?.name || "";
  const banner = (d: Draft) => {
    const p = d.studio?.promo;
    return p ? [p.style, p.label, p.heading].join(" · ") : "";
  };
  const pages = (d: Draft) =>
    d.studio?.pages
      ?.map((p) => p.label + (p.enabled ? "" : " (hidden)"))
      .join(", ") || "";
  const a = lookFor(base),
    b = lookFor(next);
  compare("Store name", base.name, next.name);
  compare("Headline", base.headline, next.headline);
  compare("Theme", theme(base), theme(next));
  compare("Colours", a.paper + " / " + a.accent, b.paper + " / " + b.accent);
  compare("Typography", a.font, b.font);
  compare(
    "Card style",
    a.frame + " · " + a.columns + " columns",
    b.frame + " · " + b.columns + " columns",
  );
  compare("Banner", banner(base), banner(next));
  compare(
    "Section order",
    base.studio?.order.join(" → ") || "",
    next.studio?.order.join(" → ") || "",
  );
  compare("Pages", pages(base), pages(next));
  compare(
    "UK retail (USD)",
    money(base.prices[productId]),
    money(next.prices[productId]),
  );
  return rows;
}
