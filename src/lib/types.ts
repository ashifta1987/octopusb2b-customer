import type { Database } from "@/lib/database.types";

export type Tables = Database["public"]["Tables"];
export type Row<T extends keyof Tables> = Tables[T]["Row"];
export type Fn = keyof Database["public"]["Functions"];

/**
 * The mother schema has 363 tables, which is large enough that supabase-js's
 * select-string type inference gives up and returns `never`. The generated
 * types themselves are fine, so we name the shape we asked for with Pick<>
 * and hand it to `.returns<T>()`. Misspell a column and this still fails to
 * compile, so no type safety is lost.
 */
export type ProductCard = Pick<
  Row<"products">,
  | "id"
  | "slug"
  | "title"
  | "image_url"
  | "moq"
  | "unit"
  | "lead_time_days"
  | "incoterm"
  | "min_price_usd_cents"
  | "currency"
  | "ready_to_ship"
  | "featured"
>;

export const PRODUCT_CARD_COLUMNS =
  "id, slug, title, image_url, moq, unit, lead_time_days, incoterm, min_price_usd_cents, currency, ready_to_ship, featured";

export type TurnkeyCard = Pick<
  Row<"turnkey_projects">,
  | "project_id"
  | "title"
  | "category"
  | "status"
  | "hero_image_path"
  | "short_reason"
  | "starting_budget_usd"
  | "budget_unit"
  | "lead_time_days"
  | "floor_area_m2"
  | "is_starter_pick"
  | "sort_rank"
>;

export const TURNKEY_CARD_COLUMNS =
  "project_id, title, category, status, hero_image_path, short_reason, starting_budget_usd, budget_unit, lead_time_days, floor_area_m2, is_starter_pick, sort_rank";
