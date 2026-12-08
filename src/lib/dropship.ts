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
