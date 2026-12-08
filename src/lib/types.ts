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

/**
 * Column grants: the anon role has COLUMN-level SELECT grants on these tables,
 * so `select("*")` fails with 42501 for signed-out visitors. Every column list
 * below was checked against the anon grants on 9 Dec. Do not add a column
 * without checking it (e.g. products.supplier_id, hs_code_status, sku and
 * selling_points_raw are NOT granted to anon).
 */
export type ProductDetail = Pick<
  Row<"products">,
  | "id"
  | "slug"
  | "title"
  | "description"
  | "image_url"
  | "category_id"
  | "moq"
  | "unit"
  | "currency"
  | "min_price_usd_cents"
  | "incoterm"
  | "lead_time_days"
  | "hs_code"
  | "origin_country"
  | "product_size_mm"
  | "colour_box_mm"
  | "carton_size_mm"
  | "qty_per_carton"
  | "gross_weight"
  | "net_weight"
  | "ready_to_ship"
  | "octopus_dropship"
  | "pool_minimum_pledge"
>;
export const PRODUCT_DETAIL_COLUMNS =
  "id, slug, title, description, image_url, category_id, moq, unit, currency, min_price_usd_cents, incoterm, lead_time_days, hs_code, origin_country, product_size_mm, colour_box_mm, carton_size_mm, qty_per_carton, gross_weight, net_weight, ready_to_ship, octopus_dropship, pool_minimum_pledge";

export type ProductMedia = Pick<Row<"product_media">, "id" | "url" | "alt" | "kind" | "sort">;
export const PRODUCT_MEDIA_COLUMNS = "id, url, alt, kind, sort";

export type ProductSpec = Pick<Row<"product_specs">, "id" | "name" | "value" | "sort">;
export const PRODUCT_SPEC_COLUMNS = "id, name, value, sort";

export type PriceTier = Pick<
  Row<"price_tiers">,
  "id" | "min_qty" | "unit_price_cents" | "unit_price_usd_cents" | "currency"
>;
export const PRICE_TIER_COLUMNS = "id, min_qty, unit_price_cents, unit_price_usd_cents, currency";

export type Category = Pick<Row<"categories">, "id" | "name" | "slug" | "parent_id">;
export const CATEGORY_COLUMNS = "id, name, slug, parent_id";

/** Turnkey project page. Budget columns are deliberately never selected. */
export type TurnkeyDetail = Pick<
  Row<"turnkey_projects">,
  | "project_id"
  | "title"
  | "category"
  | "hero_image_path"
  | "hero_image_alt"
  | "short_reason"
  | "overview_md"
  | "highlights"
  | "best_markets"
  | "hub_label"
  | "lead_time_days"
  | "floor_area_m2"
  | "is_starter_pick"
>;
export const TURNKEY_DETAIL_COLUMNS =
  "project_id, title, category, hero_image_path, hero_image_alt, short_reason, overview_md, highlights, best_markets, hub_label, lead_time_days, floor_area_m2, is_starter_pick";

export type TurnkeyPackage = Pick<
  Row<"turnkey_packages">,
  "package_id" | "tier_name" | "tier_label" | "tier_rank" | "space_label" | "capacity_label" | "container_label" | "lead_time_days" | "items_count" | "summary_md"
>;
export const TURNKEY_PACKAGE_COLUMNS =
  "package_id, tier_name, tier_label, tier_rank, space_label, capacity_label, container_label, lead_time_days, items_count, summary_md";

export type TurnkeyEquipment = Pick<
  Row<"turnkey_equipment">,
  "line_id" | "package_id" | "group_label" | "name" | "spec_md" | "quantity" | "unit" | "sort_order"
>;
export const TURNKEY_EQUIPMENT_COLUMNS =
  "line_id, package_id, group_label, name, spec_md, quantity, unit, sort_order";

export type TurnkeySource = Pick<Row<"turnkey_project_sources">, "title" | "region_label" | "description" | "sort_order">;
export const TURNKEY_SOURCE_COLUMNS = "title, region_label, description, sort_order";

/** Function return rows — RPCs are typed by the generated Functions map. */
export type Functions = Database["public"]["Functions"];
export type RpcRow<F extends Fn> = Functions[F]["Returns"] extends (infer R)[] ? R : never;

export type DropshipCatalogueRow = RpcRow<"get_dropship_catalogue">;
export type DropshipCountry = RpcRow<"get_dropship_countries">;
