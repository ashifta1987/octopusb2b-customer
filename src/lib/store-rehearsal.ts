// A single-unit, in-memory rehearsal. No provider, real reservation, order ID or warehouse call.
import type { InventoryLine } from "./store-readiness.ts";
export type Stage = "reserved" | "paid" | "packed" | "dispatched" | "delivered" | "cancelled" | "held" | "refunded";
export type Trial = { stage: Stage; total: number; history: string[] };
export type TrialEvent = "paid" | "declined" | "expired" | "stock lost" | "pack" | "dispatch" | "deliver" | "refund";

export function startTrial(line: InventoryLine): Trial {
  if (line.issue || line.margin == null || line.margin < 1500 || !Number.isSafeInteger(line.retail) ||
      line.retail < 1 || line.retail > 999999999 || !line.delivery || !line.cost) throw Error("Check prices first.");
  return {stage:"reserved", total:line.retail, history:["One unit reserved"]};
}
export function trialStep(t: Trial, event: TrialEvent, paidCents?: number): Trial {
  const move = (stage: Stage, note: string) => ({...t,stage,history:[...t.history,note]});
  switch (t.stage) {
    case "reserved":
      if (event === "paid") return paidCents === t.total ? move("paid","Payment matched") : move("held","Payment mismatch · shipment held");
      if (event === "expired" || event === "declined") return move("cancelled","Reservation released");
      break;
    case "paid":
      if (event === "pack") return move("packed","Packed");
      if (event === "stock lost") return move("held","Stock lost · shipment held");
      break;
    case "packed":
      if (event === "dispatch") return move("dispatched","Dispatched");
      if (event === "stock lost") return move("held","Stock lost · shipment held");
      break;
    case "dispatched":
      if (event === "deliver") return move("delivered","Delivered");
      break;
    case "held":
      if (event === "refund") return move("refunded","Refund simulated · reservation released");
  }
  return t;
}
export const scenarios = {
  "Successful delivery": ["paid","pack","dispatch","deliver"],
  "Payment declined": ["declined"],
  "Payment expired": ["expired"],
  "Stock lost after payment": ["paid","stock lost","refund"],
  "Amount mismatch": ["paid","refund"],
} as const;
export type Scenario = keyof typeof scenarios;
export function rehearse(line: InventoryLine, scenario: Scenario) {
  const trial = startTrial(line);
  const amount = trial.total + (scenario === "Amount mismatch" ? 1 : 0);
  return scenarios[scenario].reduce<Trial>((t,event) => trialStep(t,event,amount),trial);
}
