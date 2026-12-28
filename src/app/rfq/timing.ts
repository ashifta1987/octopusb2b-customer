// Delivery timing choices on the quote request form.
export const timings = [
  ["", "No fixed date"],
  ["immediate", "Immediate"],
  ["1_month", "Within 1 month"],
  ["3_months", "Within 3 months"],
  ["custom", "Custom date"],
] as const;

const iso = (d: Date) => d.toISOString().slice(0, 10);

function addMonths(from: Date, months: number) {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(from.getUTCDate(), last));
  return iso(d);
}

// Drafts saved before these choices existed hold only a date.
export function draftTiming(timing?: string, date?: string) {
  if (timing !== undefined && timings.some(([value]) => value === timing)) return timing;
  return date ? "custom" : "";
}

/** date: latest delivery date (YYYY-MM-DD). text: what the sourcing team reads. */
export function neededBy(timing: string, custom: string, now = new Date()):
  { date: string; text: string } | { error: string } {
  if (timing === "") return { date: "", text: "" };
  if (timing === "immediate") return { date: iso(now), text: "Immediate" };
  if (timing === "1_month" || timing === "3_months") {
    const date = addMonths(now, timing === "1_month" ? 1 : 3);
    return { date, text: `${timing === "1_month" ? "Within 1 month" : "Within 3 months"} (by ${date})` };
  }
  if (timing !== "custom") return { error: "Choose when you need the goods." };
  const parsed = new Date(`${custom}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(custom) || Number.isNaN(parsed.getTime()) || iso(parsed) !== custom)
    return { error: "Choose the date you need the goods." };
  // One day of slack: the buyer's today can be behind the server's UTC date.
  if (custom < iso(new Date(now.getTime() - 86400000))) return { error: "Choose today or a future date." };
  return { date: custom, text: custom };
}
