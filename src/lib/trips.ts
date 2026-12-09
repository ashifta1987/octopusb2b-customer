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
  | "trip_report"
  | "client_message"
  | "confirmed_at"
  | "completed_at"
  | "cancelled_at"
  | "created_at"
>;
/* guide_name is NOT selected: the authenticated role has no grant on it, and
   supabase-js fails the whole query on one ungranted column, which took the
   trip page down. Grant it in the mother app if customers should see their
   guide's name, then add it back here. */
export const TRIP_COLUMNS =
  "id, seq, project_id, status, start_on, end_on, days, travellers, included_travellers, visa_letters, car_days, airport_pickups, hotel_help, day_cents, extra_traveller_day_cents, visa_letter_cents, car_day_cents, airport_pickup_cents, hotel_help_cents, list_cents, itinerary, trip_report, client_message, confirmed_at, completed_at, cancelled_at, created_at";

/**
 * Travellers. file_path is DELIBERATELY NOT SELECTED for pages: the passport
 * path is read only inside the passport server actions (to sign a 60-second
 * URL or to delete the object) and is never rendered, logged or sent to the
 * browser. See src/app/visit-china/[id]/actions.ts.
 */
export type Traveller = Pick<T["tk_trip_travellers"]["Row"], "id" | "full_name" | "position" | "created_at">;
export const TRAVELLER_COLUMNS = "id, full_name, position, created_at";

export type TripFee = Pick<T["tk_trip_fees"]["Row"], "id" | "amount_cents" | "currency" | "status" | "version">;
export const TRIP_FEE_COLUMNS = "id, amount_cents, currency, status, version";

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

/**
 * The trip label, formatted in the app instead of through tk_trip_label().
 *
 * tk_trip_label is SECURITY DEFINER with no ownership check and is not granted
 * to the authenticated role, so every call failed with "permission denied for
 * function" — and the trips list called it once per trip. It only formats
 * start_on, end_on, days and travellers, all of which we already hold, so
 * there is nothing to ask the database for.
 *
 * Matches the SQL exactly: 'China visit 3 Mar 2027 to 7 Mar 2027 (5 days, 2
 * travellers)'. Dates are DATE columns, so they are read in UTC to stop a
 * timezone shifting the day.
 */
export function tripLabel(t: {
  start_on: string | null;
  end_on: string | null;
  days: number | null;
  travellers: number | null;
}): string {
  const day = (iso: string | null) => {
    if (!iso) return null;
    const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return null;
    return `${d.getUTCDate()} ${d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })} ${d.getUTCFullYear()}`;
  };
  const days = t.days ?? 0;
  const travellers = t.travellers ?? 0;
  const from = day(t.start_on);
  const to = days > 1 ? day(t.end_on) : null;
  const when = from ? from + (to ? ` to ${to}` : "") : "";
  const dayWord = days === 1 ? "day" : "days";
  const travellerWord = travellers === 1 ? "traveller" : "travellers";
  return `China visit ${when} (${days} ${dayWord}, ${travellers} ${travellerWord})`.replace("  ", " ");
}
