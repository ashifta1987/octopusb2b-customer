import type { Json } from "@/lib/database.types";

/**
 * Readers for functions that return untyped Json.
 *
 * Keys are CONFIRMED from the function source (BRIEF §3c, 9 Dec) — no
 * fallback lists. A missing key reads as null / [] so the page shows "—" or an
 * empty state, never an invented number.
 *
 * The one reader still built on a guess is the shipping-address reader in
 * src/app/dropship/orders/[number]/page.tsx (store_orders.shipping_address
 * is a typed Json column, not covered by §3c).
 */

export type Obj = { [k: string]: Json | undefined };

export const isObj = (v: Json | undefined | null): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: Json | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: Json | undefined) => (typeof v === "string" && v.trim() ? v : null);
const bool = (v: Json | undefined) => (typeof v === "boolean" ? v : null);
const obj = (v: Json | undefined): Obj => (isObj(v) ? v : {});
const list = (v: Json | undefined): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);

/** Generic helpers kept for the shipping-address reader. */
export function pickStr(o: Obj, keys: string[]): string | null {
  for (const k of keys) {
    const v = str(o[k]);
    if (v) return v;
  }
  return null;
}
export function pickNum(o: Obj, keys: string[]): number | null {
  for (const k of keys) {
    const v = num(o[k]);
    if (v != null) return v;
  }
  return null;
}

/* ---- ds_dashboard() -------------------------------------------------------
 * wallet { wallet_cents, available_cents, held_cents, waiting_cents,
 *          waiting_orders, to_pay } · store { shop_domain, status,
 * last_sync_at, needs_reconnect } · plan { plan_trial, grace, grace_ends_at }
 * · recent_orders · attention [ { kind, message, href, count } ] · sync {
 * failed_pushes, push_failed, rate_unmapped, rate_name } · low, margin,
 * cost_up, last_order_at, dropship_status
 */
export function readDsDashboard(json: Json | null) {
  const o = obj(json ?? undefined);
  const wallet = obj(o.wallet);
  const store = obj(o.store);
  const sync = obj(o.sync);
  // `low` is listed without a type; accept a count or a list.
  const low = Array.isArray(o.low) ? o.low.length : num(o.low);
  return {
    waitingOrders: num(wallet.waiting_orders),
    waitingCents: num(wallet.waiting_cents),
    walletAvailableCents: num(wallet.available_cents),
    low,
    lastOrderAt: str(o.last_order_at),
    dropshipStatus: str(o.dropship_status),
    store: {
      shopDomain: str(store.shop_domain),
      status: str(store.status),
      lastSyncAt: str(store.last_sync_at),
      needsReconnect: bool(store.needs_reconnect) ?? false,
    },
    failedPushes: num(sync.failed_pushes),
    attention: list(o.attention).map((a) => ({
      kind: str(a.kind),
      message: str(a.message),
      href: str(a.href),
      count: num(a.count),
    })),
  };
}

/* ---- wh_portal_inventory(p_org) -------------------------------------------
 * skus [ { sku, name, barcode, on_hand, reserved, available, incoming,
 *          days_cover, shipped_30d, image_path, weight_g, has_battery,
 *          has_liquid, status, warehouse, warehouse_code } ] · totals ·
 * by_warehouse
 */
export function readWhInventory(json: Json | null) {
  return list(obj(json ?? undefined).skus).map((r) => ({
    id: str(r.id),
    sku: str(r.sku),
    name: str(r.name),
    onHand: num(r.on_hand),
    reserved: num(r.reserved),
    available: num(r.available),
    incoming: num(r.incoming),
    daysCover: num(r.days_cover),
    shipped30d: num(r.shipped_30d),
    status: str(r.status),
    warehouse: str(r.warehouse),
    hasBattery: bool(r.has_battery),
    hasLiquid: bool(r.has_liquid),
  }));
}

/* ---- ds_order_detail_events(p_so) → [ { kind, title, body, amount_cents } ]
 * No timestamp in the payload. */
export function readDsOrderEvents(json: Json | null) {
  return list(json ?? undefined).map((e) => ({
    kind: str(e.kind),
    title: str(e.title),
    body: str(e.body),
    amountCents: num(e.amount_cents),
  }));
}

/* ---- ds_channels_page() ---------------------------------------------------
 * connections [ { platform, shop, store_url, status, connected_at,
 *   last_sync_at, last_error, sync_stock, sync_prices, send_tracking,
 *   cancel_on_store_cancel, settings } ] · waitlist · stores_used ·
 * stores_limit · plan_name · billing_enabled
 */
export function readDsChannels(json: Json | null) {
  const o = obj(json ?? undefined);
  return {
    connections: list(o.connections).map((c) => ({
      id: str(c.id),
      platform: str(c.platform),
      shop: str(c.shop),
      storeUrl: str(c.store_url),
      status: str(c.status),
      connectedAt: str(c.connected_at),
      lastSyncAt: str(c.last_sync_at),
      lastError: str(c.last_error),
      syncStock: bool(c.sync_stock),
      syncPrices: bool(c.sync_prices),
      sendTracking: bool(c.send_tracking),
    })),
    storesUsed: num(o.stores_used),
    storesLimit: num(o.stores_limit),
    planName: str(o.plan_name),
  };
}

/* ---- tk_trip_estimate(...) ------------------------------------------------
 * lines [ { code, label, qty, unit_cents, total_cents } ] · list_cents · days
 * · travellers · included_travellers. No currency key: USD is assumed.
 */
export function readTripEstimate(json: Json | null) {
  const o = obj(json ?? undefined);
  return {
    totalCents: num(o.list_cents),
    currency: "USD",
    days: num(o.days),
    lines: list(o.lines).map((l) => ({
      code: str(l.code),
      label: str(l.label),
      qty: num(l.qty),
      unitCents: num(l.unit_cents),
      amountCents: num(l.total_cents),
    })),
  };
}

/* ---- tk_request_trip(...) → { trip, code, seq, project_id, … } ----------- */
export function readTripRequestId(json: Json | null) {
  return str(obj(json ?? undefined).trip);
}

/* ---- terms_versions.sections → [ { no, title, body } ] (confirmed) ------- */
export function readTermsSections(json: Json | null) {
  return list(json ?? undefined).map((s) => ({ no: num(s.no), heading: str(s.title), body: str(s.body) }));
}

/* ---- my_account_team() → team [ { staff_user_id, name, title, email, phone,
 *      office, hours, out_of_office, assigned_at } ] ------------------------ */
export function readAccountTeam(json: Json | null) {
  return list(obj(json ?? undefined).team).map((p) => ({
    name: str(p.name),
    title: str(p.title),
    email: str(p.email),
    phone: str(p.phone),
    office: str(p.office),
    hours: str(p.hours),
    outOfOffice: bool(p.out_of_office) ?? false,
  }));
}
