export type FreightStage = "estimate" | "dispatch";
export type FreightKind = "quote" | "order" | "pool" | "project";
export type FreightContext = {
  reference: string;
  stage: FreightStage;
  product: string;
  quantity: number;
  country?: string;
  city?: string;
  terms?: string;
};

export function seaHref(kind: FreightKind, code: string, qty?: number) {
  const params = new URLSearchParams({ mode: "sea", [kind]: code });
  if (kind === "pool" && qty) params.set("qty", String(qty));
  return "/warehouse/shipment?" + params;
}

export function orderFreightStage(order: {
  status: string; delivered_at: string | null; quote_id: string | null;
  rfq_id: string | null; pool_id: string | null;
}, shipments: { status: string }[] | null): FreightStage | null {
  if (!(order.quote_id || order.rfq_id || order.pool_id) || order.delivered_at ||
      !shipments || shipments.some(s => !["draft", "priced"].includes(s.status))) return null;
  if (["balance_pending", "balance_paid", "ready_to_ship"].includes(order.status)) return "dispatch";
  return ["pi_issued", "deposit_pending", "deposit_paid", "confirmed", "in_production", "qc"].includes(order.status)
    ? "estimate" : null;
}

export function projectFreightStage(project: { status: string; stage: string }): FreightStage | null {
  if (project.status !== "open") return null;
  if (project.stage === "shipment") return "dispatch";
  return ["enquiry", "consultation", "design", "sourcing", "quote_deposit", "production_qc"].includes(project.stage)
    ? "estimate" : null;
}

export const estimateRequest = "Please estimate sea freight and delivery time. Reconfirm both before dispatch.";
export const dispatchRequest = "Please confirm final sea freight and estimated delivery time using packed weights and dimensions. Check any freight already included. Wait for my approval before booking.";

export function seaNotes(stage: FreightStage, notes: string, context?: FreightContext) {
  return [
    stage === "dispatch" ? "DISPATCH REVIEW" : "EARLY ESTIMATE",
    context?.reference, context?.terms,
    stage === "dispatch" ? dispatchRequest : estimateRequest,
    notes && "Customer notes · " + notes,
  ].filter(Boolean).join("\n");
}
