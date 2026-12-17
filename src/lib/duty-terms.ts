/** Wording for what a price says about import duties. */
export type DutyTerms = "DDP" | "DAP" | null | undefined;

export function dutyLabel(t: DutyTerms): { short: string; long: string; tone: "green" | "amber" | "grey" } {
  if (t === "DDP") return { short: "Duty paid", long: "Import duties are included (DDP).", tone: "green" };
  if (t === "DAP") return { short: "Duties on delivery", long: "Import duties and taxes are payable by the receiver on delivery (DAP).", tone: "grey" };
  return { short: "Duties may apply", long: "Duty terms for this service are not confirmed yet; import duties may be charged on delivery.", tone: "amber" };
}

export const DUTY_CHIP: Record<"green" | "amber" | "grey", string> = {
  green: "bg-[#ECFDF5] text-[#047857]",
  amber: "bg-[#FFF7ED] text-[#B45309]",
  grey: "bg-[#F3F4F6] text-[#6B7280]",
};
