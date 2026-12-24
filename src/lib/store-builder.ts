/**
 * Store builder rules, as pure functions.
 *
 * Only products available for dropshipping can be used. The page reads the dropshipping catalogue and nothing else, and
 * readyToDropship() drops anything that cannot ship now. A product ID that is not in that list (a sourcing product, or one
 * that has since sold out) is held back by reviewStore(), whatever the saved draft says.
 *
 * publicStore() copies safe fields only, for the preview and to spot unpublished changes. The published store itself is
 * built by the database (ds_store_publish), which checks every product again. Money is in US cents and percentages in basis points.
 */
export type StoreProduct = {
  id: string; title: string; description: string; category: string; image: string | null;
  minQty: number; goodsCents: number; handlingCents: number;
};
export type Shipping = { cents: number; daysMin: number | null; daysMax: number | null };
/** Cheapest live delivery price for one piece, by product. Missing = not known. */
export type ShippingMap = ReadonlyMap<string, Shipping>;

export const THEMES = {
  rose: { label: "Rose", accent: "#ffbdd1", ink: "#3a0a1c" },
  sea: { label: "Sea", accent: "#bfe6f7", ink: "#07304a" },
  lime: { label: "Lime", accent: "#dcef8b", ink: "#263009" },
  clay: { label: "Clay", accent: "#f4c6a3", ink: "#43200a" },
} as const;
export type Theme = keyof typeof THEMES;

export type Draft = {
  productIds: string[];
  /** Selling prices the merchant has set, by product. */
  prices: Record<string, number>;
  feeBp: number;
  name: string; headline: string; theme: Theme; email: string; returns: string;
  /** Selling country the prices were set for. Empty until the first save. */
  country: string;
};
export const EMPTY_DRAFT: Draft = { productIds: [], prices: {}, feeBp: 300, name: "", headline: "", theme: "sea", email: "", returns: "", country: "" };

export type PublicStore = {
  name: string; headline: string; theme: Theme; country: string; email: string | null; returns: string | null;
  products: { id: string; title: string; description: string; category: string; image: string | null; minQty: number; priceCents: number }[];
};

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

/** Delivered cost × 2.5, rounded up to end in .99. */
export const suggestedPrice = (cost: number) => Math.ceil((cost * 2.5 + 1) / 100) * 100 - 1;

export type Pricing = {
  state: "no_delivery" | "no_price" | "loss" | "low" | "ok";
  cost: number | null; suggested: number | null; price: number | null;
  fee: number | null; profit: number | null; marginBp: number | null;
};
export function priceProduct(p: StoreProduct, draft: Pick<Draft, "prices" | "feeBp">, shipping: ShippingMap): Pricing {
  const ship = shipping.get(p.id);
  const price = draft.prices[p.id] > 0 ? draft.prices[p.id] : null;
  const cost = ship ? p.goodsCents + p.handlingCents + ship.cents : null;
  const base = { cost, suggested: cost == null ? null : suggestedPrice(cost), price, fee: null, profit: null, marginBp: null };
  if (cost == null) return { ...base, state: "no_delivery" };
  if (price == null) return { ...base, state: "no_price" };
  const fee = Math.ceil((price * draft.feeBp) / 10000);
  const profit = price - cost - fee;
  const marginBp = Math.floor((profit * 10000) / price);
  return { ...base, fee, profit, marginBp, state: profit <= 0 ? "loss" : marginBp < MIN_MARGIN_BP ? "low" : "ok" };
}

const HELD = {
  no_delivery: "The delivery cost to this country is not known.",
  no_price: "No selling price yet.",
  loss: "The price would lose money.",
} as const;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export type Review = {
  live: StoreProduct[]; low: StoreProduct[];
  held: { id: string; title: string; reason: string }[];
  blockers: string[];
};
export function reviewStore(products: StoreProduct[], draft: Draft, shipping: ShippingMap): Review {
  const byId = new Map(products.map(p => [p.id, p]));
  const out: Review = { live: [], low: [], held: [], blockers: [] };
  for (const id of new Set(draft.productIds)) {
    const p = byId.get(id);
    if (!p) { out.held.push({ id, title: "Product no longer listed", reason: "It is not available for dropshipping." }); continue; }
    const { state } = priceProduct(p, draft, shipping);
    if (state === "ok" || state === "low") {
      out.live.push(p);
      if (state === "low") out.low.push(p);
    } else out.held.push({ id, title: p.title, reason: HELD[state] });
  }
  if (!out.live.length) out.blockers.push("Set a profitable selling price on at least one product.");
  if (!/[\p{L}\p{N}]/u.test(draft.name)) out.blockers.push("Give your store a name.");
  if (/octopus/i.test([draft.name, draft.headline, draft.returns].join(" "))) out.blockers.push("Remove the word Octopus from your store text. Shoppers see only your brand.");
  if (draft.email.trim() && !EMAIL.test(draft.email.trim())) out.blockers.push("Check the support email address.");
  return out;
}

export function publicStore(live: StoreProduct[], draft: Draft, country: string): PublicStore {
  return {
    name: draft.name.trim(), headline: draft.headline.trim(), theme: draft.theme, country,
    email: draft.email.trim() || null, returns: draft.returns.trim() || null,
    products: live.map(p => ({
      id: p.id, title: p.title, description: p.description, category: p.category, image: p.image, minQty: p.minQty, priceCents: draft.prices[p.id],
    })),
  };
}
export function publishStore(products: StoreProduct[], draft: Draft, shipping: ShippingMap, country: string, acceptLow: boolean):
  { ok: true; store: PublicStore } | { ok: false; message: string } {
  const review = reviewStore(products, draft, shipping);
  if (review.blockers.length) return { ok: false, message: review.blockers[0] };
  if (review.low.length && !acceptLow) return { ok: false, message: "Confirm the low-margin prices first." };
  return { ok: true, store: publicStore(review.live, draft, country) };
}

const text = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : "");
const isTheme = (x: unknown): x is Theme => typeof x === "string" && Object.hasOwn(THEMES, x);

/** The saved draft as the database returns it. Keep only values of the right shape. */
export function readDraft(raw: unknown): Draft {
  if (!raw || typeof raw !== "object") return EMPTY_DRAFT;
  const v = raw as Partial<Record<keyof Draft, unknown>>;
  const prices = v.prices && typeof v.prices === "object" ? Object.entries(v.prices).filter(([, n]) => Number.isSafeInteger(n) && (n as number) > 0) : [];
  return {
    productIds: Array.isArray(v.productIds) ? v.productIds.filter((x): x is string => typeof x === "string") : [],
    prices: Object.fromEntries(prices) as Record<string, number>,
    feeBp: Number.isSafeInteger(v.feeBp) && (v.feeBp as number) >= 0 && (v.feeBp as number) <= 2000 ? (v.feeBp as number) : EMPTY_DRAFT.feeBp,
    name: text(v.name, 60), headline: text(v.headline, 80), email: text(v.email, 200), returns: text(v.returns, 1000),
    theme: isTheme(v.theme) ? v.theme : EMPTY_DRAFT.theme,
    country: /^[A-Z]{2}$/.test(text(v.country, 3)) ? text(v.country, 2) : "",
  };
}
export function readStore(raw: unknown): PublicStore | null {
  const v = raw as PublicStore | null;
  return v && typeof v === "object" && typeof v.name === "string" && Array.isArray(v.products) && isTheme(v.theme) ? v : null;
}
/** Does the published store already say what the draft says? The database orders keys its own way and picks the photo. */
export function sameStore(a: PublicStore, b: PublicStore) {
  const flat = (s: PublicStore) => JSON.stringify([s.name, s.headline, s.theme, s.country, s.email, s.returns,
    s.products.map(p => [p.id, p.title, p.description, p.category, p.minQty, p.priceCents])]);
  return flat(a) === flat(b);
}

/** Refusals written for the merchant arrive as "CODE: sentence". Anything else stays private. */
const SAID = /^(?:STORE_CHANGED|NO_PRODUCTS|INVALID_NAME|INVALID_EMAIL|TEXT_CHECK|NO_FEES|NOT_DROPSHIP|PRODUCT_TEXT|PRICE_TOO_LOW|DROPSHIP_PAUSED|ROLE_FORBIDDEN|FEATURE_OFF): (.+)$/;
export const storeError = (message: string, fallback: string) => SAID.exec(message)?.[1] ?? fallback;

/** Shoppers cannot open a store or check out yet (GAPS.md), so production never offers this page. */
export const storeBuilderEnabled = () => process.env.VERCEL_ENV !== "production";
