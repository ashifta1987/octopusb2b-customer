export const statusLabels: Record<string,string> = {
  not_started: "Not started", draft: "Draft", submitted: "Submitted", in_review: "Under review",
  verified: "Approved", more_info: "More information required", rejected: "Rejected",
  expired: "Expired", suspended: "Suspended",
};

export function documentsFor(country: string, taxType?: string): Record<string,string> {
  const business_registration = country === "AE" ? "Trade licence or registration certificate" : "Business registration or incorporation certificate";
  const tax_registration = (taxType || (country === "IN" ? "GST" : country === "AE" ? "VAT" : "GST or VAT")) + " registration certificate";
  return { business_registration, tax_registration, authorised_id: "Representative ID (optional unless requested)" };
}

export function expiryError(fields: Record<string,string>, today: string) {
  for (const key of Object.keys(documentsFor(fields.country))) {
    if (!fields[key]) {
      if (key !== "authorised_id") return "Upload both required certificates.";
      continue;
    }
    const date = fields[key + "_expiry"];
    if (date === "none") continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) return "Enter the expiry date or confirm the document has no expiry.";
    if (date < today) return "Replace expired documents before submitting.";
  }
  return "";
}
