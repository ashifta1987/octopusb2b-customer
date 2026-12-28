import type { Tone } from "@/components/catalogue/parts";

/** Human label + chip tone for status strings from the backend. */

const SHIPMENT: Record<string, { label: string; tone: Tone; group: string }> = {
  draft: { label: "Draft", tone: "grey", group: "booked" },
  priced: { label: "Priced", tone: "grey", group: "booked" },
  created: { label: "Booked", tone: "grey", group: "booked" },
  label_ready: { label: "Booked", tone: "grey", group: "booked" },
  picked_up: { label: "Collected", tone: "blue", group: "transit" },
  in_transit: { label: "In transit", tone: "blue", group: "transit" },
  out_for_delivery: { label: "Out for delivery", tone: "blue", group: "transit" },
  delivered: { label: "Delivered", tone: "green", group: "delivered" },
  exception: { label: "Needs attention", tone: "amber", group: "exception" },
  returned: { label: "Returned", tone: "red", group: "exception" },
};

export const SHIPMENT_GROUPS = [
  { key: "transit", label: "In transit" },
  { key: "booked", label: "Booked" },
  { key: "exception", label: "Needs attention" },
  { key: "delivered", label: "Delivered" },
] as const;

export function shipmentStatus(s: string) {
  return SHIPMENT[s] ?? { label: humanise(s), tone: "grey" as Tone, group: "other" };
}

export function shipmentStatusesFor(group: string) {
  return Object.entries(SHIPMENT)
    .filter(([, v]) => v.group === group)
    .map(([k]) => k);
}

export function humanise(s: string | null | undefined) {
  const t = (s ?? "").replace(/[_-]+/g, " ").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : "—";
}

/** Payment state of an invoice-like document, derived from amounts and due date. */
export function invoiceState(d: {
  amount_cents: number | null;
  paid_cents: number;
  due_at: string | null;
  status: string | null;
  doc_type: string;
}): { label: string; tone: Tone } {
  const s = (d.status ?? "").toLowerCase();
  if (s === "void" || s === "voided" || s === "cancelled") return { label: "Void", tone: "grey" };
  if (/credit/.test(d.doc_type)) return { label: humanise(d.status) === "—" ? "Credit" : humanise(d.status), tone: "blue" };
  if (s==="paid"||/receipt/i.test(d.doc_type))return {label:"Paid",tone:"green"};
  if (d.amount_cents != null && d.paid_cents >= d.amount_cents && d.amount_cents > 0) return { label: "Paid", tone: "green" };
  if (d.due_at && new Date(d.due_at).getTime() < Date.now()) return { label: "Overdue", tone: "red" };
  if (d.paid_cents > 0) return { label: "Part paid", tone: "amber" };
  return { label: d.status ? humanise(d.status) : "Unpaid", tone: "amber" };
}

export function money(cents: number | null | undefined, currency: string | null | undefined) {
  if (cents == null) return "—";
  const c = (currency ?? "USD").trim();
  const sym = c === "USD" ? "US$" : c;
  return `${sym} ${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const RFQ: Record<string, { label: string; tone: Tone; who: string }> = {
  draft: { label: "Draft", tone: "grey", who: "You" },
  submitted: { label: "Sent", tone: "blue", who: "Octopus sourcing" },
  assigned: { label: "Assigned", tone: "blue", who: "Octopus sourcing" },
  quoting: { label: "Quoting", tone: "blue", who: "Octopus sourcing" },
  quoted: { label: "Quote ready", tone: "green", who: "You" },
  accepted: { label: "Accepted", tone: "green", who: "—" },
  expired: { label: "Expired", tone: "red", who: "—" },
  cancelled: { label: "Cancelled", tone: "grey", who: "—" },
};
export function rfqStatus(s: string) {
  return RFQ[s] ?? { label: humanise(s), tone: "grey" as Tone, who: "—" };
}

const QUOTE: Record<string, { label: string; tone: Tone; group: string }> = {
  draft: { label: "Draft", tone: "grey", group: "other" },
  sent: { label: "Awaiting you", tone: "amber", group: "awaiting" },
  viewed: { label: "Awaiting you", tone: "amber", group: "awaiting" },
  approved: { label: "Accepted", tone: "green", group: "accepted" },
  rejected: { label: "Declined", tone: "grey", group: "declined" },
  expired: { label: "Expired", tone: "red", group: "expired" },
  superseded: { label: "Superseded", tone: "grey", group: "declined" },
};
export function quoteStatus(s: string, validUntil?: string | null) {
  const base = QUOTE[s] ?? { label: humanise(s), tone: "grey" as Tone, group: "other" };
  // A quote past its validity date reads as expired even before the backend flips it.
  if (base.group === "awaiting" && validUntil && new Date(validUntil).getTime() < Date.now()) {
    return { label: "Expired", tone: "red" as Tone, group: "expired" };
  }
  return base;
}

const PLEDGE: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "Deposit due", tone: "amber" },
  paid: { label: "Deposit paid", tone: "blue" },
  confirmed: { label: "Confirmed", tone: "green" },
  shipped: { label: "Shipped", tone: "blue" },
  delivered: { label: "Delivered", tone: "green" },
  withdrawn: { label: "Withdrawn", tone: "grey" },
  defaulted: { label: "Lapsed", tone: "red" },
};
export function pledgeStatus(s: string) {
  return PLEDGE[s] ?? { label: humanise(s), tone: "grey" as Tone };
}

/** The fourteen order_status values, grouped the way the Orders screen reads
 *  them. Every value has a home: a disputed order must never hide inside
 *  "Closed", so it gets a tab of its own. */
const ORDER_GROUP: Record<string, string> = {
  pi_issued: "awaiting_payment",
  deposit_pending: "awaiting_payment",
  balance_pending: "awaiting_payment",
  deposit_paid: "in_production",
  confirmed: "in_production",
  in_production: "in_production",
  qc: "in_production",
  balance_paid: "in_production",
  ready_to_ship: "in_production",
  shipped: "in_transit",
  delivered: "closed",
  closed: "closed",
  cancelled: "closed",
  disputed: "disputed",
};

export const ORDER_TABS = [
  { key: "all", label: "All" },
  { key: "awaiting_payment", label: "Awaiting payment" },
  { key: "in_production", label: "In production" },
  { key: "in_transit", label: "In transit" },
  { key: "closed", label: "Closed" },
  { key: "disputed", label: "Disputed" },
] as const;

/** Once goods have arrived or the order has ended, claims and support apply instead of cancellation. */
export function canRequestCancellation(s: string) {
  return !["delivered", "closed", "cancelled"].includes(s);
}

export function orderStatus(s: string) {
  const group = ORDER_GROUP[s] ?? "in_production";
  const tone =
    s === "disputed"
      ? ("red" as const)
      : s === "cancelled"
        ? ("grey" as const)
        : group === "awaiting_payment"
          ? ("amber" as const)
          : group === "closed"
            ? ("green" as const)
            : ("blue" as const);
  return { group, tone, label: humanise(s) };
}
