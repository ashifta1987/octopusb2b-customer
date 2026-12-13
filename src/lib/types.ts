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
  | "category_id"
>;

export const PRODUCT_CARD_COLUMNS =
  "id, slug, title, image_url, moq, unit, lead_time_days, incoterm, min_price_usd_cents, currency, ready_to_ship, featured, category_id";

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

/* ---------------- Stage 5: org-scoped reads (RLS via my_org_ids) ---------------- */
/* These tables are org-scoped. RLS already restricts rows to the viewer's
   organisations — never add an org_id filter. Column grants for the
   authenticated role could not be checked overnight (no test session). */

export type ShipmentRow = Pick<
  Row<"shipments">,
  | "id"
  | "code"
  | "status"
  | "eta"
  | "order_id"
  | "service_code"
  | "tracking_no"
  | "parcels"
  | "weight_kg"
  | "bl_release_state"
  | "bl_released_at"
  | "last_event_at"
  | "created_at"
  | "tracking_token"
>;
export const SHIPMENT_COLUMNS =
  "id, code, status, eta, order_id, service_code, tracking_no, parcels, weight_kg, bl_release_state, bl_released_at, last_event_at, created_at, tracking_token";

export type OrderRef = Pick<Row<"orders">, "id" | "code" | "title" | "incoterm" | "quantity">;
export const ORDER_REF_COLUMNS = "id, code, title, incoterm, quantity";

export type DocumentRow = Pick<
  Row<"documents">,
  | "id"
  | "number"
  | "doc_type"
  | "status"
  | "created_at"
  | "due_at"
  | "amount_cents"
  | "paid_cents"
  | "currency"
  | "order_id"
  | "pdf_path"
>;
export const DOCUMENT_COLUMNS =
  "id, number, doc_type, status, created_at, due_at, amount_cents, paid_cents, currency, order_id, pdf_path";

export type OrgBilling = Pick<
  Row<"organizations">,
  "id" | "name" | "registration_no" | "city" | "country"
>;
export const ORG_BILLING_COLUMNS = "id, name, registration_no, city, country";

/* ---------------- Stage 3: buying (org-scoped) ---------------- */

export type RfqRow = Pick<
  Row<"rfqs">,
  | "id"
  | "code"
  | "title"
  | "status"
  | "quantity"
  | "unit"
  | "target_price_cents"
  | "currency"
  | "incoterm"
  | "destination_city"
  | "destination_country"
  | "needed_by"
  | "created_at"
  | "product_id"
>;
export const RFQ_COLUMNS =
  "id, code, title, status, quantity, unit, target_price_cents, currency, incoterm, destination_city, destination_country, needed_by, created_at, product_id";

export type QuoteRow = Pick<
  Row<"quotes">,
  | "id"
  | "code"
  | "rfq_id"
  | "status"
  | "quantity"
  | "unit_price_cents"
  | "shipping_cents"
  | "currency"
  | "incoterm"
  | "lead_time_days"
  | "moq"
  | "notes"
  | "valid_until"
  | "created_at"
>;
export const QUOTE_COLUMNS =
  "id, code, rfq_id, status, quantity, unit_price_cents, shipping_cents, currency, incoterm, lead_time_days, moq, notes, valid_until, created_at";

export type QuoteFactory = Pick<
  Database["public"]["Views"]["quote_factory"]["Row"],
  "quote_id" | "country" | "province" | "verified"
>;
export const QUOTE_FACTORY_COLUMNS = "quote_id, country, province, verified";

export type QuoteListItem = Pick<
  Row<"quote_list_items">,
  "id" | "product_id" | "quantity" | "target_price_minor" | "customisation" | "notes" | "saved_for_later" | "seq"
>;
/**
 * Quote cart line with its product joined in one trip (BRIEF §3B).
 * RLS scopes quote_list_items to my_org_ids(); `authenticated` has every
 * column except added_by. `products` is null if the product is no longer
 * visible (archived, supplier paused). `product_id` is added to the brief's
 * select so the price tiers can be looked up.
 */
export type QuoteCartLine = QuoteListItem & {
  products: Pick<Row<"products">, "title" | "slug" | "image_url" | "unit" | "moq" | "incoterm"> | null;
};
export const QUOTE_CART_COLUMNS =
  "id, seq, product_id, quantity, notes, target_price_minor, customisation, saved_for_later, products(title, slug, image_url, unit, moq, incoterm)";

export type PledgeRow = Pick<Row<"pool_pledges">, "id" | "pool_id" | "qty" | "status" | "joined_at">;
export const PLEDGE_COLUMNS = "id, pool_id, qty, status, joined_at";

export type PoolRef = Pick<Row<"pools">, "id" | "code" | "product_id" | "filled_qty" | "target_qty" | "status">;
export const POOL_REF_COLUMNS = "id, code, product_id, filled_qty, target_qty, status";

/** Function return rows — RPCs are typed by the generated Functions map. */
export type Functions = Database["public"]["Functions"];
export type RpcRow<F extends Fn> = Functions[F]["Returns"] extends (infer R)[] ? R : never;

export type DropshipCatalogueRow = RpcRow<"get_dropship_catalogue">;
export type DropshipCountry = RpcRow<"get_dropship_countries">;

/* ---- Orders list ------------------------------------------------------ */

export type OrderRow = Pick<
  Row<"orders">,
  | "id"
  | "code"
  | "title"
  | "status"
  | "quantity"
  | "incoterm"
  | "unit_price_cents"
  | "total_cents"
  | "paid_cents"
  | "deposit_cents"
  | "currency"
  | "created_at"
  | "balance_due_at"
  | "delivered_at"
>;
export const ORDER_COLUMNS =
  "id, code, title, status, quantity, incoterm, unit_price_cents, total_cents, paid_cents, deposit_cents, currency, created_at, balance_due_at, delivered_at";

/* ---- Plan ------------------------------------------------------------- */

export type SaasPlan = Pick<
  Row<"saas_plans">,
  "code" | "service" | "name" | "description" | "billing_interval" | "price_cents" | "currency" | "sort_order"
>;
export const SAAS_PLAN_COLUMNS =
  "code, service, name, description, billing_interval, price_cents, currency, sort_order";

export type SaasSubscription = Pick<
  Row<"saas_subscriptions">,
  | "id"
  | "plan_code"
  | "status"
  | "payment_option"
  | "current_period_start"
  | "current_period_end"
  | "cancel_at_period_end"
  | "suspended_at"
  | "cancelled_at"
  | "created_at"
>;
export const SAAS_SUBSCRIPTION_COLUMNS =
  "id, plan_code, status, payment_option, current_period_start, current_period_end, cancel_at_period_end, suspended_at, cancelled_at, created_at";
