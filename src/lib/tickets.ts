/**
 * Ticket vocabularies.
 *
 * PRIORITIES — fixed by sla_policies (BRIEF §3d). An unknown value silently
 * falls back to a 24h SLA, so only these four are ever sent.
 *
 * CATEGORIES — free text in the database. This is the app's list; keep it
 * stable so the back office sees one vocabulary. Add to it, don't rename.
 */
export const TICKET_PRIORITIES = [
  { value: "urgent", label: "Urgent — goods or money at risk now", sla: "2 h response" },
  { value: "high", label: "High — blocking an order", sla: "8 h response" },
  { value: "normal", label: "Normal", sla: "24 h response" },
  { value: "low", label: "Low — a question, no rush", sla: "48 h response" },
] as const;

export const TICKET_CATEGORIES = [
  { value: "order", label: "An order or shipment" },
  { value: "payment", label: "A payment, invoice or the wallet" },
  { value: "sourcing", label: "A quote or sourcing request" },
  { value: "dropship", label: "Dropship or my store" },
  { value: "warehouse", label: "My stock in the warehouse" },
  { value: "general", label: "Something else" },
] as const;
