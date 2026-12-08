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

/**
 * Turnkey card. PK is `project_id` — there is no `id` and no `slug`.
 * `starting_budget_usd` is deliberately not selected: turnkey is always
 * "price on enquiry", so the number never reaches the page.
 */
export type TurnkeyCard = Pick<
  Row<"turnkey_projects">,
  | "project_id"
  | "title"
  | "category"
  | "hero_image_path"
  | "hero_image_alt"
  | "short_reason"
  | "lead_time_days"
  | "floor_area_m2"
  | "is_starter_pick"
  | "sort_rank"
>;

export const TURNKEY_CARD_COLUMNS =
  "project_id, title, category, hero_image_path, hero_image_alt, short_reason, lead_time_days, floor_area_m2, is_starter_pick, sort_rank";

/** Function return rows — RPCs are typed by the generated Functions map. */
export type Functions = Database["public"]["Functions"];
export type RpcRow<F extends Fn> = Functions[F]["Returns"] extends (infer R)[] ? R : never;

export type DropshipCatalogueRow = RpcRow<"get_dropship_catalogue">;
export type DropshipCountry = RpcRow<"get_dropship_countries">;
