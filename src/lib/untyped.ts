import type { Json } from "@/lib/database.types";

/**
 * Readers for functions that return untyped Json (stage 6 and 7).
 *
 * EVERY key below is a guess. The generated types say only `Json`, and no
 * signed-in response has been seen. Each reader:
 *   - tries a short list of plausible keys, taken from the column names of the
 *     table the function most likely reads;
 *   - returns null / [] when nothing matches, so the page shows "—" or an
 *     empty state, never an invented number.
 *
 * The full list of guessed keys is copied into NIGHT-REPORT.md
 * ("Untyped JSON guesses, stage 6–7"). Keep the two in step.
 */

export type Obj = { [k: string]: Json | undefined };

export const isObj = (v: Json | undefined | null): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

export function pickNum(o: Obj, keys: string[]): number | null {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
  }
  return null;
}
export function pickStr(o: Obj, keys: string[]): string | null {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === "string" && v.trim()) return v;
  }
  return null;
}
export function pickBool(o: Obj, keys: string[]): boolean | null {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === "boolean") return v;
  }
  return null;
}
/** First array found under any of `keys`, or the value itself if it is an array. */
export function pickList(v: Json | null | undefined, keys: string[]): Obj[] {
  if (Array.isArray(v)) return v.filter(isObj);
  if (!isObj(v)) return [];
  for (const k of keys) {
    const x = v[k];
    if (Array.isArray(x)) return x.filter(isObj);
  }
  return [];
}

/* ---- G1 ds_dashboard() ---------------------------------------------------- */
export const G1_DS_DASHBOARD = {
  productsLive: ["products_live", "live_products", "listings_live", "live_count"],
  ordersToday: ["orders_today", "today_orders"],
  awaitingDispatch: ["awaiting_dispatch", "to_dispatch", "open_orders"],
  lowStock: ["low_stock", "low_stock_count"],
  privateUnits: ["private_units", "own_stock_units", "private_stock_units"],
};
export function readDsDashboard(json: Json | null) {
  const o = isObj(json) ? json : {};
  return {
    productsLive: pickNum(o, G1_DS_DASHBOARD.productsLive),
    ordersToday: pickNum(o, G1_DS_DASHBOARD.ordersToday),
    awaitingDispatch: pickNum(o, G1_DS_DASHBOARD.awaitingDispatch),
    lowStock: pickNum(o, G1_DS_DASHBOARD.lowStock),
    privateUnits: pickNum(o, G1_DS_DASHBOARD.privateUnits),
  };
}

/* ---- G2 wh_portal_inventory(p_org) ---------------------------------------- */
export const G2_WH_INVENTORY = {
  list: ["items", "stock", "inventory", "rows"],
  itemId: ["item_id", "id"],
  name: ["name", "title", "item_name", "product_title"],
  sku: ["sku", "item_sku", "octopus_sku"],
  bin: ["bin", "bin_code", "location"],
  onHand: ["on_hand", "qty_on_hand", "on_hand_qty", "qty"],
  reserved: ["reserved", "qty_reserved", "reserved_qty"],
  available: ["available", "qty_available", "available_qty"],
  daysHeld: ["days_held", "age_days", "days"],
  condition: ["condition", "status", "stock_status"],
};
export function readWhInventory(json: Json | null) {
  const g = G2_WH_INVENTORY;
  return pickList(json, g.list).map((r) => ({
    itemId: pickStr(r, g.itemId),
    name: pickStr(r, g.name),
    sku: pickStr(r, g.sku),
    bin: pickStr(r, g.bin),
    onHand: pickNum(r, g.onHand),
    reserved: pickNum(r, g.reserved),
    available: pickNum(r, g.available),
    daysHeld: pickNum(r, g.daysHeld),
    condition: pickStr(r, g.condition),
  }));
}

/* ---- G3 ds_order_detail_events(p_so) -------------------------------------- */
export const G3_DS_ORDER_EVENTS = {
  list: ["events", "items", "timeline"],
  at: ["created_at", "at", "occurred_at"],
  title: ["title", "label", "kind"],
  body: ["body", "detail", "description"],
};
export function readDsOrderEvents(json: Json | null) {
  const g = G3_DS_ORDER_EVENTS;
  return pickList(json, g.list).map((e) => ({
    at: pickStr(e, g.at),
    title: pickStr(e, g.title),
    body: pickStr(e, g.body),
  }));
}

/* ---- G4 ds_channels_page() ------------------------------------------------ */
export const G4_DS_CHANNELS = {
  list: ["channels", "connections", "items"],
  name: ["name", "label", "platform", "channel"],
  channel: ["channel", "platform", "code"],
  status: ["status", "state"],
  store: ["store_url", "shop_domain", "store_address", "domain"],
  lastSync: ["last_sync_at", "synced_at", "last_synced_at"],
  log: ["log", "sync_log", "recent"],
  logAt: ["created_at", "at"],
  logWhat: ["message", "what", "event", "kind"],
  logResult: ["result", "status", "ok"],
};
export function readDsChannels(json: Json | null) {
  const g = G4_DS_CHANNELS;
  return {
    channels: pickList(json, g.list).map((c) => ({
      name: pickStr(c, g.name),
      channel: pickStr(c, g.channel),
      status: pickStr(c, g.status),
      store: pickStr(c, g.store),
      lastSync: pickStr(c, g.lastSync),
    })),
    log: pickList(json, g.log).map((l) => ({
      at: pickStr(l, g.logAt),
      channel: pickStr(l, g.channel),
      what: pickStr(l, g.logWhat),
      result: pickStr(l, g.logResult) ?? (pickBool(l, ["ok"]) == null ? null : pickBool(l, ["ok"]) ? "ok" : "failed"),
    })),
  };
}

/* ---- G5 tk_trip_estimate(...) --------------------------------------------- */
export const G5_TRIP_ESTIMATE = {
  total: ["total_cents", "estimate_cents", "total_minor", "list_cents"],
  currency: ["currency"],
  lines: ["lines", "items", "breakdown"],
  label: ["label", "name", "description"],
  amount: ["amount_cents", "total_cents", "cents"],
  days: ["days"],
};
export function readTripEstimate(json: Json | null) {
  const g = G5_TRIP_ESTIMATE;
  const o = isObj(json) ? json : {};
  return {
    totalCents: pickNum(o, g.total),
    currency: pickStr(o, g.currency) ?? "USD",
    days: pickNum(o, g.days),
    lines: pickList(json, g.lines).map((l) => ({ label: pickStr(l, g.label), amountCents: pickNum(l, g.amount) })),
  };
}

/* ---- G6 tk_request_trip(...) return --------------------------------------- */
export const G6_TRIP_REQUEST = { id: ["trip_id", "id"] };
export function readTripRequestId(json: Json | null) {
  if (typeof json === "string") return json;
  return isObj(json) ? pickStr(json, G6_TRIP_REQUEST.id) : null;
}

/* ---- G7 terms_versions.sections ------------------------------------------- */
export const G7_TERMS_SECTIONS = {
  list: ["sections", "items"],
  heading: ["heading", "title", "name"],
  body: ["body", "text", "content", "markdown", "md"],
};
export function readTermsSections(json: Json | null) {
  const g = G7_TERMS_SECTIONS;
  return pickList(json, g.list).map((s) => ({ heading: pickStr(s, g.heading), body: pickStr(s, g.body) }));
}

/* ---- G8 my_account_team() ------------------------------------------------- */
export const G8_ACCOUNT_TEAM = {
  list: ["team", "members", "people"],
  name: ["full_name", "name"],
  role: ["role", "title"],
  email: ["email"],
};
export function readAccountTeam(json: Json | null) {
  const g = G8_ACCOUNT_TEAM;
  return pickList(json, g.list).map((p) => ({ name: pickStr(p, g.name), role: pickStr(p, g.role), email: pickStr(p, g.email) }));
}
