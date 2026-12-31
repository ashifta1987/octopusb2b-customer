import {readStudio,type StudioContent} from "./studio-content.ts";
import {readDesign,type Design} from "./store-design.ts";
/**
 * Store builder rules, as pure functions.
 *
 * Only inventory-backed My Products offers intersected with the dropshipping catalogue are eligible. Then
 * readyToDropship() drops anything that cannot ship now. A product ID that is not in that list (a sourcing product, or one
 * that has since sold out) is held back by reviewStore(), whatever the saved draft says.
 *
 * The external AI brief is optional. aiBrief() writes what that AI needs: the saved products
 * and selling prices, never a cost, fee or margin. Money is in US cents and percentages in basis points.
 */
export type StoreProduct = {
  id: string; title: string; description: string; category: string; image: string | null;
  minQty: number; goodsCents: number; handlingCents: number;
};
type Offer = {id:string; goods:number; title:string; description:string; image:string; minQty:number};
/** Database-produced eligibility snapshot. A missing or obsolete feed never means all products. */
export function selectedOffers(raw: unknown): Map<string,Offer> {
  const result = new Map<string,Offer>();
  if (!Array.isArray(raw)) return result;
  for (const o of raw) {
    if (!o || typeof o.id !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(o.id)
      || typeof o.title !== "string" || !o.title.trim() || typeof o.description !== "string"
      || !Number.isSafeInteger(o.goods) || o.goods <= 0 || o.minQty !== 1
      || typeof o.image !== "string" || !/^https:\/\/(qrawnqpxvtjmgncxmffu|ydbxqrizjxpduqbgnwxg)\.supabase\.co\/storage\/v1\/object\/public\/dropship-media\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp|avif)$/.test(o.image)) continue;
    result.set(o.id, o);
  }
  return result;
}
export type Shipping = { cents: number; daysMin: number | null; daysMax: number | null };
/** Cheapest live delivery price for one piece, by product. Missing = not known. */
export type ShippingMap = ReadonlyMap<string, Shipping>;

/** Kept in saved stores because the database asks for one. Merchants no longer choose it here. */
const THEMES = ["rose", "sea", "lime", "clay"] as const;
export type Theme = typeof THEMES[number];

export type Draft = {
  projectRef?:{id:string;revision:number};
  design?:Design;
  studio?:StudioContent;
  productIds: string[];
  /** Selling prices the merchant has set, by product. */
  prices: Record<string, number>;
  feeBp: number;
  name: string; headline: string; theme: Theme; email: string; returns: string;
  /** Selling country the prices were set for. Empty until the first save. */
  country: string;
};
export const EMPTY_DRAFT: Draft = { productIds: [], prices: {}, feeBp: 300, name: "", headline: "", theme: "sea", email: "", returns: "", country: "" };

export const MIN_MARGIN_BP = 1500;

/** Can this row of the dropshipping catalogue ship now? Unknown stock counts as no. */
export function readyToDropship(
  row: { stock_status: string | null; only_for_you?: boolean | null },
  stock: { ready_to_ship: boolean; qc_passed: boolean | null } | undefined,
) {
  if (["in_stock", "low_stock", "low"].includes(row.stock_status ?? "") === false) return false;
  // The merchant's own private stock has no public warehouse record.
  if (row.only_for_you) return true;
  return !!stock && stock.ready_to_ship && stock.qc_passed !== false;
}

/** Product eligibility only. Market delivery and margin checks still run separately. */
export function builderStatus(
  row: { product_id: string; stock_status: string | null; only_for_you?: boolean | null; images: string[] | null; processing_cents: number | null; min_order_qty?: number | null },
  stock: { ready_to_ship: boolean; qc_passed: boolean | null; own_units?: number | null } | undefined,
  offer: Offer | undefined,
) {
  const hold = (label: string) => ({eligible:false,label});
  if (stock?.qc_passed === false) return hold("Warehouse inspection failed");
  if (!row.images?.length) return hold("Needs a separate dropshipping photo from HQ");
  if (stock?.own_units === 0 || ["out","out_of_stock"].includes(row.stock_status ?? "")) return hold("Out of stock");
  if ((row.min_order_qty ?? 1) > 1) return hold("Requires a single-unit listing");
  if (!offer || offer.id !== row.product_id) return hold("Listing or selected variants need review");
  if (!row.images.includes(offer.image)) return hold("Photo changed. Reload to check it again.");
  if (!readyToDropship(row,stock)) return hold(stock ? "Not ready to ship" : "Stock check unavailable");
  if (row.processing_cents == null) return hold("Handling fee unavailable");
  return {eligible:true,label:"Eligible for preview"};
}

/** Delivered cost × 2.5, rounded up to end in .99. */
export const suggestedPrice = (cost: number) => Math.ceil((cost * 2.5 + 1) / 100) * 100 - 1;

/** Lowest price that keeps this margin after every cost and the payment fee. Null when the margin and fee leave nothing. */
export function priceForMargin(cost: number, feeBp: number, marginBp: number): number | null {
  const left = 10000 - feeBp - marginBp;
  if (!(marginBp > 0) || left < 500) return null;
  let price = Math.ceil((cost * 10000) / left);
  // The fee is rounded up to a cent, so the exact answer can be a few cents short.
  while ((price - cost - Math.ceil((price * feeBp) / 10000)) * 10000 < marginBp * price) price++;
  return price;
}

export type Pricing = {
  state: "no_delivery" | "no_price" | "loss" | "low" | "ok";
  cost: number | null; suggested: number | null; price: number | null;
  fee: number | null; profit: number | null; marginBp: number | null;
};
export function priceProduct(p: StoreProduct, draft: Pick<Draft, "prices" | "feeBp">, shipping: ShippingMap): Pricing {
  const ship = shipping.get(p.id);
  const valid = (n:number) => Number.isSafeInteger(n) && n >= 0 && n <= 999999999;
  const price = valid(draft.prices[p.id]) && draft.prices[p.id] > 0 ? draft.prices[p.id] : null;
  const cost = ship && valid(ship.cents) && valid(p.goodsCents) && valid(p.handlingCents)
    && valid(draft.feeBp) && draft.feeBp <= 2000 ? p.goodsCents + p.handlingCents + ship.cents : null;
  const base = { cost, suggested: cost == null ? null : suggestedPrice(cost), price, fee: null, profit: null, marginBp: null };
  if (cost == null) return { ...base, state: "no_delivery" };
  if (price == null) return { ...base, state: "no_price" };
  const fee = Math.ceil((price * draft.feeBp) / 10000);
  const profit = price - cost - fee;
  const marginBp = Math.floor((profit * 10000) / price);
  return { ...base, fee, profit, marginBp, state: profit <= 0 ? "loss" : marginBp < MIN_MARGIN_BP ? "low" : "ok" };
}

/** Gives each chosen product without a price the suggested one. A price the merchant set is never changed. */
export function fillPrices(products: StoreProduct[], draft: Draft, shipping: ShippingMap): Draft["prices"] | null {
  const prices = { ...draft.prices };
  let added = false;
  for (const p of products) {
    if (!draft.productIds.includes(p.id)) continue;
    const { state, suggested } = priceProduct(p, draft, shipping);
    if (state === "no_price" && suggested != null) { prices[p.id] = suggested; added = true; }
  }
  return added ? prices : null;
}

const HELD = {
  no_delivery: "The delivery cost to this country is not known.",
  no_price: "No selling price yet.",
  loss: "The price would lose money.",
  low: "The selling price must leave at least 15% after delivery and payment fees.",
} as const;
export type Review = {
  live: StoreProduct[]; low: StoreProduct[];
  held: { id: string; title: string; reason: string }[];
};
export function reviewStore(products: StoreProduct[], draft: Draft, shipping: ShippingMap): Review {
  const byId = new Map(products.map(p => [p.id, p]));
  const out: Review = { live: [], low: [], held: [] };
  for (const id of new Set(draft.productIds)) {
    const p = byId.get(id);
    if (!p) { out.held.push({ id, title: "Product no longer listed", reason: "It is not available for dropshipping." }); continue; }
    const { state } = priceProduct(p, draft, shipping);
    if (state === "ok") out.live.push(p);
    else {
      if (state === "low") out.low.push(p);
      out.held.push({ id, title: p.title, reason: HELD[state] });
    }
  }
  return out;
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
/** The message the merchant gives to ChatGPT, Claude, Gemini or Grok. It holds what a shopper may see, and nothing else. */
export function aiBrief(live: StoreProduct[], draft: Pick<Draft, "name" | "prices">, countryLabel: string): string {
  const name = oneLine(draft.name);
  return [
    `Build me an online store${name ? ` called "${name}"` : ""}.`,
    "",
    `Sell only to: ${countryLabel}`,
    "Currency: US dollars. The prices below are final and include delivery.",
    "",
    `Products (${live.length}). Use these products only, with these exact prices:`,
    ...live.flatMap((p, i) => [
      "",
      `${i + 1}. ${oneLine(p.title)}`,
      `   Price: US$${(draft.prices[p.id] / 100).toFixed(2)}`,
      ...(p.minQty > 1 ? [`   Smallest order: ${p.minQty}`] : []),
      ...(p.category ? [`   Category: ${oneLine(p.category)}`] : []),
      ...(p.description ? [`   Description: ${oneLine(p.description)}`] : []),
      ...(p.image ? [`   Photo: ${p.image}`] : []),
      `   Product reference (keep it in the store's data, do not show it): ${p.id}`,
    ]),
    "",
    "What the store needs:",
    "- A home page, a page for each product, a cart, and delivery, returns and contact pages.",
    "- A design that works well on phones.",
    "- Do not invent reviews, discounts, stock numbers, delivery times or product details.",
    "- Do not mention Octopus or any supplier anywhere on the store.",
    "- Leave checkout off until I connect my own payment account.",
    "",
    `First ask me for ${name ? "" : "my store name, "}my style, contact email and returns policy. Show me a preview, and do not publish it until I say yes.`,
  ].join("\n");
}

const text = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : "");
const isTheme = (x: unknown): x is Theme => THEMES.includes(x as Theme);

/** The saved draft as the database returns it. Keep only values of the right shape. */
export function readDraft(raw: unknown): Draft {
  if (!raw || typeof raw !== "object") return EMPTY_DRAFT;
  const v = raw as Partial<Record<keyof Draft, unknown>>;
  const studio=readStudio(v.studio,Array.isArray(v.productIds)?v.productIds:[]);
  const prices = v.prices && typeof v.prices === "object" ? Object.entries(v.prices).filter(([, n]) => Number.isSafeInteger(n) && (n as number) > 0) : [];
  return {
    productIds: Array.isArray(v.productIds) ? v.productIds.filter((x): x is string => typeof x === "string") : [],
    prices: Object.fromEntries(prices) as Record<string, number>,
    feeBp: Number.isSafeInteger(v.feeBp) && (v.feeBp as number) >= 0 && (v.feeBp as number) <= 2000 ? (v.feeBp as number) : EMPTY_DRAFT.feeBp,
    name: text(v.name, 60), headline: text(v.headline, 80), email: text(v.email, 200), returns: text(v.returns, 1000),
    ...(studio?{studio}:{}),
    ...(readDesign(v.design) ? {design:readDesign(v.design)} : {}),
    theme: isTheme(v.theme) ? v.theme : EMPTY_DRAFT.theme,
    country: /^[A-Z]{2}$/.test(text(v.country, 3)) ? text(v.country, 2) : "",
  };
}
/** Refusals written for the merchant arrive as "CODE: sentence". Anything else stays private. */
const SAID = /^(?:STORE_CHANGED|NO_PRODUCTS|INVALID_NAME|INVALID_EMAIL|TEXT_CHECK|NO_FEES|NOT_DROPSHIP|PRODUCT_TEXT|PRICE_TOO_LOW|DROPSHIP_PAUSED|ROLE_FORBIDDEN|FEATURE_OFF): (.+)$/;
export const storeError = (message: string, fallback: string) => SAID.exec(message)?.[1] ?? fallback;

