import type { Database } from "@/lib/database.types";
import type { Tone } from "@/components/catalogue/parts";

type Views = Database["public"]["Views"];
type Tables = Database["public"]["Tables"];

export type PoolRow = Pick<
  Tables["pools"]["Row"],
  "id" | "code" | "product_id" | "status" | "target_qty" | "filled_qty" | "min_pledge" | "max_buyers" | "pool_price_minor" | "final_price_minor" | "currency" | "deadline_at" | "deposit_pct" | "qc_included"
>;
export const POOL_COLUMNS =
  "id, code, product_id, status, target_qty, filled_qty, min_pledge, max_buyers, pool_price_minor, final_price_minor, currency, deadline_at, deposit_pct, qc_included";

export type MyPledge = Pick<
  Views["pool_pledge_mine_view"]["Row"],
  "id" | "pool_id" | "pool_code" | "qty" | "status" | "deposit_minor" | "currency" | "deadline_at" | "product_title" | "product_slug" | "pool_status" | "order_code" | "joined_at"
>;
export const MY_PLEDGE_COLUMNS =
  "id, pool_id, pool_code, qty, status, deposit_minor, currency, deadline_at, product_title, product_slug, pool_status, order_code, joined_at";

export type PoolMember = Pick<Views["pool_public_view"]["Row"], "buyer_code" | "country" | "is_mine" | "joined_at" | "qty" | "status">;
export type PoolEvent = Pick<Views["pool_public_events"]["Row"], "id" | "created_at" | "kind" | "title" | "body" | "qty">;

export const POOL_GROUPS = {
  open: ["open"],
  filled: ["locked", "confirmed", "shipped", "completed"],
  expired: ["expired", "cancelled"],
} as const;

export function poolState(p: Pick<PoolRow, "status" | "filled_qty" | "target_qty">): { label: string; tone: Tone } {
  const pct = p.target_qty > 0 ? Math.min(100, Math.round((p.filled_qty / p.target_qty) * 100)) : 0;
  switch (p.status) {
    case "open":
      return pct >= 75 ? { label: `${pct}% filled`, tone: "amber" } : { label: "Open", tone: "blue" };
    case "locked":
    case "confirmed":
      return { label: "Filled", tone: "green" };
    case "shipped":
      return { label: "Shipped", tone: "blue" };
    case "completed":
      return { label: "Completed", tone: "green" };
    case "expired":
      return { label: "Expired", tone: "red" };
    case "cancelled":
      return { label: "Cancelled", tone: "grey" };
    default:
      return { label: p.status, tone: "grey" };
  }
}

export function pct(filled: number, target: number) {
  return target > 0 ? Math.min(100, Math.round((filled / target) * 100)) : 0;
}
