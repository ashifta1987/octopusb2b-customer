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

/**
 * Is this product orderable right now?
 *
 * The audit of 9 Dec found an out-of-stock item sitting under a "ready to
 * ship" tab with a "Push to store" button: a merchant could publish a listing
 * for stock that does not exist. `null` means the backend did not say, which
 * is treated as "do not promise" rather than as available.
 */
export function inStock(row: DropshipCatalogueRow): boolean | null {
  switch (row.stock_status) {
    case "in_stock":
    case "low_stock":
    case "low":
      return true;
    case "out_of_stock":
    case "out":
      return false;
    default:
      return null;
  }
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
  shippingCents: number | null;
  landedCents: number | null;
  daysMin: number | null;
  daysMax: number | null;
};

export type DsVariant = {
  id: string | null;
  sku: string | null;
  stock: number | null;
  priceCents: number | null;
  options: string | null;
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
  weightG: number | null;
  stockStatus: string | null;
  variants: DsVariant[];
  routes: DsRoute[];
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
      shippingCents: num(r.est_shipping_cents),
      landedCents: num(r.landed_price_cents),
      daysMin: num(r.est_days_min),
      daysMax: num(r.est_days_max),
    }))
    .filter((r) => r.country);
}

export function readDropshipProduct(json: Json | null): DsProduct | null {
  // Some functions wrap the row: { product: {...} }. Accept either.
  const root = isObj(json ?? undefined) ? (json as Obj) : null;
  if (!root) return null;
  const p = isObj(root.product) ? (root.product as Obj) : root;

  const variantsRaw = arr(p.variants ?? root.variants);
  return {
    title: str(p.title),
    description: str(p.description),
    images: Array.isArray(p.images) ? p.images.filter((x): x is string => typeof x === "string") : [],
    modelNo: str(p.model_no),
    sku: str(p.octopus_sku),
    hsCode: str(p.hs_code),
    origin: str(p.origin_country),
    minOrder: num(p.min_order_qty),
    hasBattery: bool(p.has_battery),
    hasLiquid: bool(p.has_liquid),
    weightG: num(p.weight_g),
    stockStatus: str(p.stock_status),
    variants: variantsRaw.map((v) => ({
      id: str(v.id),
      sku: str(v.octopus_sku),
      stock: num(v.stock_qty),
      priceCents: num(v.price_cents),
      options: optionsLabel(v.options),
    })),
    routes: readRoutes(p.routes ?? root.routes),
  };
}
