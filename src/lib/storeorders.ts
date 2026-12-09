import type { Database } from "@/lib/database.types";
import type { Tone } from "@/components/catalogue/parts";
import { humanise } from "@/lib/status";

type T = Database["public"]["Tables"];

export type StoreOrder = Pick<
  T["store_orders"]["Row"],
  | "id"
  | "order_number"
  | "external_order_name"
  | "channel"
  | "kind"
  | "merchant_status"
  | "destination_country"
  | "buyer_name"
  | "shipping_method"
  | "shipping_address"
  | "incoterm"
  | "product_cents"
  | "processing_cents"
  | "shipping_cents"
  | "total_cents"
  | "buyer_currency"
  | "created_at"
  | "delivered_at"
  | "cancelled_at"
  | "hold_reason"
>;
export const STORE_ORDER_COLUMNS =
  "id, order_number, external_order_name, channel, kind, merchant_status, destination_country, buyer_name, shipping_method, shipping_address, incoterm, product_cents, processing_cents, shipping_cents, total_cents, buyer_currency, created_at, delivered_at, cancelled_at, hold_reason";

export type StoreOrderItem = Pick<
  T["store_order_items"]["Row"],
  "id" | "store_order_id" | "product_id" | "title_snapshot" | "variant_label" | "model_no" | "qty" | "unit_product_cents" | "line_product_cents" | "buyer_unit_price_cents" | "declared_usd_cents"
>;
export const STORE_ORDER_ITEM_COLUMNS =
  "id, store_order_id, product_id, title_snapshot, variant_label, model_no, qty, unit_product_cents, line_product_cents, buyer_unit_price_cents, declared_usd_cents";

export type Listing = Pick<T["dropship_listings"]["Row"], "id" | "product_id" | "title" | "price_mode" | "sync_price" | "sync_stock" | "saved_at" | "publish_as">;
export const LISTING_COLUMNS = "id, product_id, title, price_mode, sync_price, sync_stock, saved_at, publish_as";

/**
 * merchant_status values are free text in the schema. Tones are assigned by
 * keyword; anything unrecognised is grey with the stored value humanised.
 */
export function storeOrderStatus(s: string): { label: string; tone: Tone } {
  const v = s.toLowerCase();
  if (/deliver/.test(v)) return { label: humanise(s), tone: "green" };
  if (/ship|transit|dispatch|handed/.test(v)) return { label: humanise(s), tone: "green" };
  if (/pack|pick|process/.test(v)) return { label: humanise(s), tone: "blue" };
  if (/cancel|refund/.test(v)) return { label: humanise(s), tone: "grey" };
  if (/hold|stock|exception|fail|problem/.test(v)) return { label: humanise(s), tone: "red" };
  return { label: humanise(s), tone: "amber" };
}

/**
 * Cancel is offered only while the order has clearly not started (BRIEF §6:
 * the action disappears, it does not fail on click). GUESS: these
 * merchant_status values mean "not started"; any other value hides the button.
 */
export const DS_CANCELLABLE_STATUSES = ["received", "new", "pending", "awaiting_payment", "awaiting_stock", "on_hold"];
