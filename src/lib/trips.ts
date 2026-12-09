import type { Database } from "@/lib/database.types";

type T = Database["public"]["Tables"];

export type Trip = Pick<
  T["tk_trips"]["Row"],
  | "id"
  | "seq"
  | "project_id"
  | "status"
  | "start_on"
  | "end_on"
  | "days"
  | "travellers"
  | "included_travellers"
  | "visa_letters"
  | "car_days"
  | "airport_pickups"
  | "hotel_help"
  | "day_cents"
  | "extra_traveller_day_cents"
  | "visa_letter_cents"
  | "car_day_cents"
  | "airport_pickup_cents"
  | "hotel_help_cents"
  | "list_cents"
  | "itinerary"
  | "guide_name"
  | "trip_report"
  | "client_message"
  | "confirmed_at"
  | "completed_at"
  | "cancelled_at"
  | "created_at"
>;
export const TRIP_COLUMNS =
  "id, seq, project_id, status, start_on, end_on, days, travellers, included_travellers, visa_letters, car_days, airport_pickups, hotel_help, day_cents, extra_traveller_day_cents, visa_letter_cents, car_day_cents, airport_pickup_cents, hotel_help_cents, list_cents, itinerary, guide_name, trip_report, client_message, confirmed_at, completed_at, cancelled_at, created_at";

/**
 * Travellers. file_path is DELIBERATELY NOT SELECTED for pages: the passport
 * path is read only inside the passport server actions (to sign a 60-second
 * URL or to delete the object) and is never rendered, logged or sent to the
 * browser. See src/app/visit-china/[id]/actions.ts.
 */
export type Traveller = Pick<T["tk_trip_travellers"]["Row"], "id" | "full_name" | "position" | "created_at">;
export const TRAVELLER_COLUMNS = "id, full_name, position, created_at";

export type TripFee = Pick<T["tk_trip_fees"]["Row"], "id" | "amount_cents" | "currency" | "status" | "version" | "approved_at" | "note">;
export const TRIP_FEE_COLUMNS = "id, amount_cents, currency, status, version, approved_at, note";

export type Service = Pick<
  T["tk_services"]["Row"],
  "code" | "group_code" | "name" | "unit" | "from_cents" | "currency" | "approx" | "rule_text" | "included_travellers" | "extra_traveller_day_cents" | "sort"
>;
export const SERVICE_COLUMNS =
  "code, group_code, name, unit, from_cents, currency, approx, rule_text, included_travellers, extra_traveller_day_cents, sort";

export function tripTone(status: string) {
  const s = status.toLowerCase();
  if (/complete/.test(s)) return "green" as const;
  if (/confirm/.test(s)) return "blue" as const;
  if (/cancel/.test(s)) return "grey" as const;
  return "amber" as const;
}
