import type { Json } from "@/lib/database.types";
import type { DropshipCatalogueRow } from "@/lib/types";
import type { Tone } from "@/components/catalogue/parts";

/**
 * Readers for the Json columns `get_dropship_catalogue` returns.
 *
 * The generated types say `variants: Json`, so the inner shape is not checked
 * at compile time. These readers only use keys that are column names on
 * `dropship_variants` (octopus_sku, stock_qty), plus one price key. If a key
 * is missing they return null and the card says so — they never guess a
 * number. `cost_cents` is Octopus's cost, not the customer's price, and is
 * deliberately never read.
 *
 * UNCONFIRMED: the variants shape has not been checked against a signed-in
 * response yet (the RPC refuses anon). See GAPS.md.
 */

type Obj = { [key: string]: Json | undefined };

function isObj(v: Json | undefined): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function variants(row: DropshipCatalogueRow): Obj[] {
  return Array.isArray(row.variants) ? row.variants.filter(isObj) : [];
}

function num(v: Json | undefined): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Lowest per-unit goods price across variants, in US cents. */
export function unitPriceCents(row: DropshipCatalogueRow): number | null {
  const prices = variants(row)
    .map((v) => num(v.price_cents))
    .filter((n): n is number => n != null);
  return prices.length ? Math.min(...prices) : null;
}

/**
 * Prices for the chosen market from the catalogue row's `routes` column.
 * Rows may carry the country on each route or omit it (the RPC was already
 * filtered by p_country); either way only routes for `country` count.
 * Returns null figures rather than guessing when the keys are absent.
 */
export function marketPrices(row: DropshipCatalogueRow, country: string): {
  goodsCents: number | null; landedCents: number | null; daysMin: number | null; daysMax: number | null; lanes: number;
} {
  const rows = (Array.isArray(row.routes) ? row.routes.filter(isObj) : []).filter((r) => {
    const c = r.destination_country ?? r.country;
    return typeof c !== "string" || c.toUpperCase() === country.toUpperCase();
  });
  const pick = (k: string) => rows.map((r) => num(r[k])).filter((n): n is number => n != null);
  const goods = pick("product_cents"), landed = pick("landed_price_cents"), lo = pick("est_days_min"), hi = pick("est_days_max");
  return {
    goodsCents: goods.length ? Math.min(...goods) : null,
    landedCents: landed.length ? Math.min(...landed) : null,
    daysMin: lo.length ? Math.min(...lo) : null,
    daysMax: hi.length ? Math.max(...hi) : null,
    lanes: rows.length,
  };
}

/**
 * Goods and Octopus processing per piece. Both are the same on every lane
 * of a product, so any route row will do; used when pricing a market that
 * has no lane of its own yet.
 */
export function baseCosts(row: DropshipCatalogueRow): { goodsCents: number | null; processingCents: number | null } {
  const rows = Array.isArray(row.routes) ? row.routes.filter(isObj) : [];
  const pick = (k: string) => rows.map((r) => num(r[k])).filter((n): n is number => n != null);
  const goods = pick("product_cents"), proc = pick("processing_cents");
  return { goodsCents: goods.length ? Math.min(...goods) : null, processingCents: proc.length ? Math.min(...proc) : null };
}

/** Units on hand across variants, or null when the stock figure is not supplied. */
export function onHand(row: DropshipCatalogueRow): number | null {
  const qty = variants(row)
    .map((v) => num(v.stock_qty))
    .filter((n): n is number => n != null);
  return qty.length ? qty.reduce((a, b) => a + b, 0) : null;
}

/** Octopus SKU of the first variant, falling back to the product model number. */
export function sku(row: DropshipCatalogueRow): string {
  const first = variants(row)[0];
  const s = first && typeof first.octopus_sku === "string" ? first.octopus_sku : null;
  return s ?? row.model_no;
}

/** First image, only if it is already a full URL. Storage paths are not guessed. */
export function imageUrl(row: DropshipCatalogueRow): string | null {
  const first = row.images?.[0];
  return first && /^https:\/\//.test(first) ? first : null;
}

export function stockChip(row: DropshipCatalogueRow): { tone: Tone; label: string } {
  if (row.only_for_you) return { tone: "blue", label: "Your stock" };
  switch (row.stock_status) {
    case "in_stock":
      return { tone: "green", label: "In stock" };
    case "low_stock":
    case "low":
      return { tone: "red", label: "Low stock" };
    case "out_of_stock":
    case "out":
      return { tone: "grey", label: "Out of stock" };
    default: {
      const label = (row.stock_status ?? "").replace(/_/g, " ").trim();
      return {
        tone: "amber",
        label: label ? label[0].toUpperCase() + label.slice(1) : "Stock unknown",
      };
    }
  }
}

export function usd(cents: number) {
  return `US$ ${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/* ------------------------------------------------------------------ */
/* get_dropship_product → Json. Same caution as above: keys are the    */
/* column names of dropship_products / dropship_variants /             */
/* dropship_routes. UNCONFIRMED against a signed-in response.          */
/* ------------------------------------------------------------------ */

function str(v: Json | undefined): string | null {
  return typeof v === "string" && v.trim() ? v : null;
}
function bool(v: Json | undefined): boolean | null {
  return typeof v === "boolean" ? v : null;
}
function arr(v: Json | undefined): Obj[] {
  return Array.isArray(v) ? v.filter(isObj) : [];
}

export type DsRoute = {
  country: string;
  method: string | null;
  incoterm: string | null;
  productCents: number | null;
  processingCents: number | null;
  shippingCents: number | null;
  landedCents: number | null;
  dutiesLabel: string | null;
  daysMin: number | null;
  daysMax: number | null;
  /** Warehouse dispatch time, separate from carrier transit. Null until the
   *  backend supplies handling_days_min / handling_days_max on the route. */
  handlingDaysMin: number | null;
  handlingDaysMax: number | null;
};

export type DsVariant = {
  id: string | null;
  sku: string | null;
  stock: number | null;
  priceCents: number | null;
  options: string | null;
  stockStatus: string | null;
};

export type DsProduct = {
  title: string | null;
  description: string | null;
  images: string[];
  modelNo: string | null;
  sku: string | null;
  hsCode: string | null;
  origin: string | null;
  minOrder: number | null;
  hasBattery: boolean | null;
  hasLiquid: boolean | null;
  hasMagnet: boolean | null;
  hasPowder: boolean | null;
  onlyForYou: boolean | null;
  weightG: number | null;
  stockStatus: string | null;
  billedWeightG: number | null;
  variants: DsVariant[];
  /** Routes for the selected destination only. */
  routes: DsRoute[];
  /** Every destination this product can reach within the merchant's markets. */
  allRoutes: DsRoute[];
};

function optionsLabel(v: Json | undefined): string | null {
  if (!isObj(v)) return null;
  const parts = Object.entries(v)
    .filter(([, x]) => typeof x === "string" || typeof x === "number")
    .map(([k, x]) => `${k}: ${x}`);
  return parts.length ? parts.join(" · ") : null;
}

export function readRoutes(v: Json | undefined): DsRoute[] {
  return arr(v)
    .map((r) => ({
      country: str(r.destination_country) ?? str(r.country) ?? "",
      method: str(r.shipping_method) ?? str(r.method),
      incoterm: str(r.incoterm),
      productCents: num(r.product_cents),
      processingCents: num(r.processing_cents),
      // get_dropship_product returns shipping_cents; keep the old key as a fallback.
      shippingCents: num(r.shipping_cents) ?? num(r.est_shipping_cents),
      landedCents: num(r.landed_price_cents),
      dutiesLabel: str(r.duties_label),
      daysMin: num(r.est_days_min),
      daysMax: num(r.est_days_max),
      handlingDaysMin: num(r.handling_days_min),
      handlingDaysMax: num(r.handling_days_max),
    }))
    .filter((r) => r.country);
}

export function readDropshipProduct(json: Json | null): DsProduct | null {
  // Some functions wrap the row: { product: {...} }. Accept either.
  const root = isObj(json ?? undefined) ? (json as Obj) : null;
  if (!root) return null;
  const p = isObj(root.product) ? (root.product as Obj) : root;

  const variantsRaw = arr(p.variants ?? root.variants);
  // Customs / hazard flags live under shipping_customs, not at the top level.
  const sc = isObj(p.shipping_customs) ? (p.shipping_customs as Obj) : {};
  return {
    title: str(p.title),
    description: str(p.description),
    images: Array.isArray(p.images) ? p.images.filter((x): x is string => typeof x === "string") : [],
    modelNo: str(p.model_no),
    sku: str(p.octopus_sku),
    hsCode: str(sc.hs_code) ?? str(p.hs_code),
    origin: str(sc.origin_country) ?? str(p.origin_country),
    minOrder: num(p.min_order_qty),
    hasBattery: bool(sc.has_battery) ?? bool(p.has_battery),
    hasLiquid: bool(sc.has_liquid) ?? bool(p.has_liquid),
    hasMagnet: bool(sc.has_magnet),
    hasPowder: bool(sc.has_powder),
    onlyForYou: bool(p.only_for_you),
    weightG: num(sc.weight_g) ?? num(p.weight_g),
    stockStatus: str(p.stock_status),
    billedWeightG: num(sc.billed_weight_g),
    variants: variantsRaw.map((v) => ({
      id: str(v.id),
      // merchants get model_no; octopus_sku is staff-only
      sku: str(v.model_no) ?? str(v.octopus_sku),
      // on_hand is masked for merchants — sellable_qty is what they can actually sell
      stock: num(v.sellable_qty) ?? num(v.available_qty) ?? num(v.stock_qty),
      priceCents: num(v.price_cents),
      options: optionsLabel(v.options),
      stockStatus: str(v.stock_status),
    })),
    routes: readRoutes(p.routes ?? root.routes),
    allRoutes: readRoutes(p.all_country_routes ?? root.all_country_routes),
  };
}

/* ------------------------------------------------------------------ */
/* get_dropship_product_stats → listing state, 30-day sales and the    */
/* merchant's own recent orders for one product.                       */
/* ------------------------------------------------------------------ */

export type DsRecentOrder = {
  orderNumber: string | null;
  country: string | null;
  qty: number | null;
  status: string | null;
  /** Full order total; only the merchant's true cost when the order has one line. */
  orderTotalCents: number | null;
  /** Goods cost of this product's line, excluding processing and shipping. */
  lineGoodsCents: number | null;
  lineCount: number | null;
};

export type DsProductStats = {
  listed: boolean;
  storeCurrency: string | null;
  retailPriceMinor: number | null;
  sold30dQty: number;
  sold30dOrders: number;
  recentOrders: DsRecentOrder[];
};

export function readProductStats(json: Json | null): DsProductStats | null {
  const o = isObj(json ?? undefined) ? (json as Obj) : null;
  if (!o) return null;
  return {
    listed: o.listed === true,
    storeCurrency: str(o.store_currency),
    retailPriceMinor: num(o.retail_price_minor),
    sold30dQty: num(o.sold_30d_qty) ?? 0,
    sold30dOrders: num(o.sold_30d_orders) ?? 0,
    recentOrders: arr(o.recent_orders).map((r) => ({
      orderNumber: str(r.order_number),
      country: str(r.destination_country),
      qty: num(r.qty),
      status: str(r.status),
      orderTotalCents: num(r.order_total_cents),
      lineGoodsCents: num(r.line_goods_cents),
      lineCount: num(r.line_count),
    })),
  };
}

/* ------------------------------------------------------------------ */
/* White-label lane names.                                             */
/*                                                                     */
/* The backend stores the carrier ("yunexpress", "4px") and the        */
/* carrier's own service label ("YunExpress Economy -with Battery").   */
/* Neither may reach a merchant: the catalogue is white-label, so a    */
/* merchant never learns who actually carries the parcel. Everything   */
/* merchant-facing goes through this map, which keys off the generic   */
/* method code only and never touches the carrier columns.             */
/* ------------------------------------------------------------------ */

const LANE_NAMES: Record<string, string> = {
  economy: "Octopus Economy",
  standard: "Octopus Standard",
  express: "Octopus Express",
  priority: "Octopus Priority",
  sea: "Octopus Sea",
};

/** Merchant-facing name for a lane. Never derived from the carrier. */
export function methodLabel(method: string | null): string {
  if (!method) return "Standard lane";
  const key = method.trim().toLowerCase();
  if (LANE_NAMES[key]) return LANE_NAMES[key];
  // Unknown code: title-case it rather than leak a raw slug.
  return key
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}
