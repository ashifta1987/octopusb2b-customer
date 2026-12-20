export const statusLabels: Record<string,string> = {
  not_started: "Not started", draft: "Draft", submitted: "Submitted", in_review: "Under review",
  verified: "Approved", more_info: "More information required", rejected: "Rejected",
  expired: "Expired", suspended: "Suspended",
};

export type AccountType = "company" | "individual";
export const accountTypes: { value: AccountType; label: string; hint: string }[] = [
  { value: "company", label: "Company", hint: "A registered business. We verify the registration and tax certificates." },
  { value: "individual", label: "Personal", hint: "Buying in your own name, no registered company. We verify a government ID." },
];
export const accountTypeOf = (v: unknown): AccountType => (v === "individual" ? "individual" : "company");

/** Documents shown for this country and kind of account. A person uploads only an ID (stored as authorised_id). */
export function documentsFor(country: string, accountType: AccountType = "company"): Record<string,string> {
  if (accountType === "individual") return { authorised_id: "Government-issued ID (passport or national ID)" };
  const certificates: Record<string,[string,string]> = {
    IN: ["Business registration or incorporation certificate", "Tax registration certificate (GST registration, if applicable)"],
    AE: ["Trade licence or registration certificate", "Tax registration certificate (VAT certificate with TRN, if applicable)"],
    GB: ["Company registration or incorporation certificate", "Tax registration certificate or VAT registration"],
    US: ["Business registration or formation certificate", "Tax registration or EIN confirmation"],
  };
  const [business_registration, tax_registration] = certificates[country] ??
    ["Business registration certificate", "Tax registration certificate"];
  return { business_registration, tax_registration, authorised_id: "Representative ID (optional unless requested)" };
}

/** Required document keys for this kind of account (mirrors customer_verification() in the database). */
export function requiredDocuments(accountType: AccountType) {
  return accountType === "individual" ? ["authorised_id"] : ["business_registration", "tax_registration"];
}

export function expiryError(fields: Record<string,string>, today: string) {
  const kind = accountTypeOf(fields.account_type);
  const required = requiredDocuments(kind);
  for (const key of Object.keys(documentsFor(fields.country, kind))) {
    if (!fields[key]) {
      if (required.includes(key)) return kind === "individual" ? "Upload your government-issued ID." : "Upload both required certificates.";
      continue;
    }
    const date = fields[key + "_expiry"];
    if (date === "none") continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) return "Enter the expiry date or confirm the document has no expiry.";
    if (date < today) return "Replace expired documents before submitting.";
  }
  return "";
}
