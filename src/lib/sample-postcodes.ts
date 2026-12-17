/**
 * Representative postcodes for the markets whose carriers price by postcode.
 * Used only to produce an indicative live quote when the merchant has not
 * given one yet; the UI always says which postcode the price is for.
 */
export const SAMPLE_POSTCODES: Record<string, { postcode: string; place: string }> = {
  AU: { postcode: "2000", place: "Sydney" },
  MY: { postcode: "50000", place: "Kuala Lumpur" },
  PH: { postcode: "1000", place: "Manila" },
  AR: { postcode: "1000", place: "Buenos Aires" },
};

export function samplePostcode(country: string): { postcode: string; place: string } | null {
  return SAMPLE_POSTCODES[country] ?? null;
}
