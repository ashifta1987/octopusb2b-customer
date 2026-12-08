/** Group free-text doc_type values into the design's tabs. The backend stores
 *  doc_type as a string with no enum in the generated types, so grouping is by
 *  keyword. UNCONFIRMED against real values — see GAPS.md. */
export const DOC_GROUPS = [
  { key: "invoices", label: "Invoices", test: /invoice|credit|proforma|receipt|debit/i },
  { key: "shipping", label: "Shipping", test: /lading|packing|shipping|waybill|airway|customs/i },
  { key: "qc", label: "QC reports", test: /qc|inspection|quality/i },
  { key: "certificates", label: "Certificates", test: /cert|declaration|origin|msds|test.?report/i },
] as const;

export function docGroup(docType: string): string {
  return DOC_GROUPS.find((g) => g.test.test(docType))?.key ?? "other";
}

export function isInvoiceType(docType: string) {
  return DOC_GROUPS[0].test.test(docType);
}
