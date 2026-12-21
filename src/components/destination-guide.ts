// International parcel terms in the YunExpress 7 Dec 2026 release.
// These are carrier conditions, not a statutory tariff database.
export type Guide = {
  details: string;
  cur: string;
  lo?: number;
  hi?: number;
  qty?: number;
  excludeMax?: boolean;
  excludeMin?: boolean;
  rate?: number;
  cny?: number;
  minimum?: number;
  term?: string;
};
export const guides: Record<string, Guide> = {
  US: {
    details:
      "Check CPSC eFiling for regulated consumer goods and confirm certificates before dispatch. Check FDA goods, cosmetics, batteries and military addresses separately. The declaration cap does not establish duty-free entry.",
    hi: 60,
    cur: "USD",
  },
  GB: {
    details:
      "UK VAT is handled separately. Seller or marketplace collection may apply. Direct limits are below £135, US$155 or €150 in the declared currency. Check offshore and military addresses. EU parcel charges do not apply.",
    hi: 135,
    cur: "GBP",
    excludeMax: true,
  },
  NO: {
    details:
      "Direct services require a valid VOEC number. The carrier caps the parcel below NOK 3,000. Invalid VOEC replacement may add 25% VAT and a 2% service fee. Postal terms differ. EU parcel charges do not apply.",
    hi: 3000,
    cur: "NOK",
    excludeMax: true,
  },
  CH: {
    details:
      "Check the daily recipient total against CHF 62. At or above this amount the carrier may collect 8.1% VAT plus assessed duty. Confirm Swiss VAT registration and filing requirements.",
    hi: 62,
    cur: "CHF",
    excludeMax: true,
  },
  CA: {
    details:
      "Carrier default DDP. Above CAD 20 the card lists an 18% sender charge on declared value. Confirm inclusion and exchange rate. Give the material and full recipient name. Multiple identical parcels can trigger commercial review.",
    hi: 99,
    cur: "USD",
    term: "DDP",
  },
  AU: {
    details:
      "Use the actual description, postcode and combined daily value for the same recipient and address. Light Parcel has a separate US$135 cap. Verify zoning and remote delivery.",
    hi: 600,
    cur: "USD",
  },
  NZ: {
    details:
      "The carrier lists NZ$2.21 clearance per qualifying parcel below NZ$1,000. Confirm inclusion in freight.",
    hi: 550,
    cur: "USD",
  },
  JP: {
    details:
      "Maximum 10 units. The card also lists ¥10,000. Check the restricted-goods list and remote islands. No APO, FPO or Amazon addresses on the main direct routes. Duty may be collected at cost.",
    hi: 60,
    qty: 10,
    cur: "USD",
  },
  IL: {
    details:
      "Pickup service. Check the 5 kg and 45 × 40 × 40 cm limits and recipient permits for wireless equipment and vehicle parts.",
    lo: 5,
    hi: 75,
    qty: 5,
    cur: "USD",
  },
  MX: {
    details:
      "Sender pays the listed 33.5% charge. Include material, type and use. Check extra duty on Chinese footwear and the Mexico prohibited list.",
    lo: 1,
    hi: 300,
    cur: "USD",
    excludeMax: true,
    rate: 33.5,
  },
  BR: {
    details:
      "Recipient pays import charges. Match name, CPF or CNPJ, phone and postcode. Direct services require an 8-digit NCM. Avoid yellow tape on the shipping carton. Verify federal and state taxes before dispatch.",
    cur: "USD",
    term: "DDU",
  },
  SG: {
    details:
      "Check the same-day recipient total. GST and permit costs may apply. Verify seller registration, destination postcode and current GST before quoting.",
    hi: 400,
    cur: "SGD",
  },
  MY: {
    details:
      "Recipient phone and delivery zone required. Confirm duties and consumption tax for reassessed parcels.",
    hi: 100,
    cur: "USD",
  },
  TH: {
    details:
      "Provide a five-digit recipient postcode and specific goods description.",
    hi: 150,
    cur: "USD",
  },
  VN: {
    details: "Provide the recipient phone and a specific goods description.",
    hi: 150,
    cur: "USD",
  },
  PH: {
    details:
      "Provide the recipient phone, province and city. Check postcode coverage and possible tax on reassessment.",
    hi: 170,
    cur: "USD",
  },
  PE: {
    details:
      "Match the recipient to a valid DNI or RUC. Confirm customs valuation and personal import eligibility.",
    hi: 200,
    cur: "USD",
  },
  KR: {
    details:
      "Match the personal clearance code, name and phone. Check the same-day total, remote postcodes and three-unit SKU guidance. General clearance may cost CNY 13 plus taxes, including for children’s goods.",
    hi: 150,
    cur: "USD",
  },
  HK: {
    details: "No more than five units of the same description per parcel.",
    hi: 110,
    cur: "USD",
  },
  MO: {
    details: "No more than five units of the same description per parcel.",
    hi: 110,
    cur: "USD",
  },
  AR: {
    details:
      "Personal imports require a valid adult tax ID, active DFE, 8-digit HS code, sale link, 4-digit postcode and 10-digit phone. Check the five-parcel annual limit. Use category-specific VAT and CIF.",
    lo: 3,
    hi: 400,
    cur: "USD",
    excludeMin: true,
  },
  CL: {
    details:
      "Only for sales without a platform tax ID. Match tax ID and phone. Under six units per recipient per batch. Sender VAT uses 19% of CIF including assessed freight and insurance. Verify city coverage.",
    lo: 1,
    hi: 500,
    qty: 5,
    cur: "USD",
    excludeMin: true,
    excludeMax: true,
    term: "DDP",
  },
  CO: {
    details:
      "CIF must be below US$200 including insurance and freight. Verify the delivery area, phone and postcode. Phones require IMEI. Confirm tax by origin. No US-origin relief assumed for Foshan.",
    hi: 200,
    qty: 6,
    cur: "USD",
    excludeMax: true,
    term: "DDP",
  },
  ZA: {
    details:
      "Check the product restrictions and detailed HS classification. No islands, PO boxes, farms or private bags.",
    hi: 30,
    cur: "USD",
  },
  MA: {
    details:
      "Carrier tax 56%. Check US$50 per SKU, up to three units per SKU and stricter electronics limits. Review quantities across the batch.",
    hi: 125,
    cur: "USD",
    rate: 56,
  },
  PK: {
    details:
      "Up to five units of the same SKU. Check restricted electronics and communications equipment.",
    hi: 3.5,
    cur: "USD",
    excludeMax: true,
  },
  RW: {
    details:
      "Personal use only. Additional clearance costs may apply to commercial consignments.",
    hi: 50,
    cur: "USD",
    excludeMax: true,
  },
  AE: {
    details:
      "The card lists 5% VAT. Verify wireless permits, product restrictions and the phone format 971 plus nine digits.",
    hi: 270,
    cur: "USD",
    rate: 5,
  },
  SA: {
    details:
      "15% VAT plus CNY 34 handling per parcel. Verify the four-letter, four-digit national short address and 966 plus nine digits. Up to two parcels per recipient daily and three units per SKU.",
    lo: 5,
    hi: 260,
    cur: "USD",
    rate: 15,
    cny: 34,
    term: "DDP",
  },
  QA: {
    details:
      "CNY 41 clearance per parcel. Mobile phones are excluded. Check communications permits.",
    lo: 5,
    hi: 244,
    qty: 3,
    cur: "USD",
    cny: 41,
    term: "DDP",
  },
  KW: {
    details:
      "Check import permissions and return restrictions. Printed advertising counts as goods.",
    lo: 5,
    hi: 300,
    qty: 3,
    cur: "USD",
    term: "DDP",
  },
  BH: {
    details:
      "Recipient permission required for children’s toys. Check restricted origins and optical products.",
    lo: 5,
    hi: 259,
    qty: 3,
    cur: "USD",
    term: "DDP",
  },
  JO: {
    details:
      "16% duty with US$7.10 minimum. Check permits for communications equipment, educational and media goods.",
    hi: 280,
    cur: "USD",
    rate: 16,
    minimum: 7.1,
    term: "DDP",
  },
  RE: {
    details:
      "Check M-PID, NS-PID and S-PID if available. French overseas territory. Mainland EU fees are not assumed.",
    cur: "USD",
    term: "DDU",
  },
  YT: {
    details:
      "Check M-PID, NS-PID and S-PID if available. French overseas territory. Mainland EU fees are not assumed.",
    cur: "USD",
    term: "DDU",
  },
  MG: {
    details:
      "Duty varies by classification. Verify the category for raw materials, machinery or finished goods.",
    cur: "USD",
    term: "DDU",
  },
  SC: {
    details: "Verify category duty, particularly for luxury and excise goods.",
    cur: "USD",
    term: "DDU",
  },
  ZM: {
    details:
      "Check tariff classification for finished, intermediate and capital goods.",
    cur: "USD",
    term: "DDU",
  },
  SN: {
    details: "Used or refurbished goods may incur higher duty.",
    cur: "USD",
    term: "DDU",
  },
  MU: {
    details:
      "Personal imports may be combined by ID and flight. Review the MUR 1,000 threshold with the carrier.",
    cur: "USD",
    term: "DDU",
  },
  AZ: {
    details:
      "Recipient pays assessed duties. Confirm import restrictions and clearance documentation.",
    cur: "USD",
    term: "DDU",
  },
  AO: {
    details:
      "Recipient pays assessed duties. Confirm import restrictions and clearance documentation.",
    cur: "USD",
    term: "DDU",
  },
  NG: {
    details:
      "Validate the recipient details and controlled goods list before dispatch.",
    cur: "USD",
  },
  GH: {
    details:
      "Validate the recipient details and controlled goods list before dispatch.",
    cur: "USD",
  },
  UG: {
    details:
      "Validate the recipient details and controlled goods list before dispatch.",
    cur: "USD",
  },
  KE: {
    details:
      "Validate the recipient details and controlled goods list before dispatch.",
    cur: "USD",
  },
  TZ: {
    details:
      "Validate the recipient details and controlled goods list before dispatch.",
    cur: "USD",
  },
  AT: {
    details:
      "Carrier VAT reference 20%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  BE: {
    details:
      "Carrier VAT reference 21%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  BG: {
    details:
      "Carrier VAT reference 20%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  HR: {
    details:
      "Carrier VAT reference 25%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  CY: {
    details:
      "Carrier VAT reference 19%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. Confirm the delivery postcode against the service coverage list.",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  CZ: {
    details:
      "Carrier VAT reference 21%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  DK: {
    details:
      "Carrier VAT reference 25%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. Check the postcode. The Faroe Islands and Greenland require separate routing.",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  EE: {
    details:
      "Carrier VAT reference 24%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  FI: {
    details:
      "Carrier VAT reference 25.5%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  FR: {
    details:
      "Carrier VAT reference 20%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. Overseas destinations require a separate route check.",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  DE: {
    details:
      "Carrier VAT reference 19%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  GR: {
    details:
      "Carrier VAT reference 24%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. Review valuation evidence and any restricted delivery area.",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  HU: {
    details:
      "Carrier VAT reference 27%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  IE: {
    details:
      "Carrier VAT reference 23%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. Keep the original invoice, purchase evidence or order confirmation. Check the HPRA restrictions for health products.",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  IT: {
    details:
      "Carrier VAT reference 22%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  LV: {
    details:
      "Carrier VAT reference 21%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  LT: {
    details:
      "Carrier VAT reference 21%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  LU: {
    details:
      "Carrier VAT reference 17%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  MT: {
    details:
      "Carrier VAT reference 18%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  NL: {
    details:
      "Carrier VAT reference 21%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  PL: {
    details:
      "Carrier VAT reference 23%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  PT: {
    details:
      "Carrier VAT reference 23%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. Check Madeira and the Azores separately.",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  RO: {
    details:
      "Carrier VAT reference 21%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  SK: {
    details:
      "Carrier VAT reference 23%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  SI: {
    details:
      "Carrier VAT reference 22%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  ES: {
    details:
      "Carrier VAT reference 21%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. Check island and special territory postcodes separately.",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
  SE: {
    details:
      "Carrier VAT reference 25%. Confirm the product rate. Supply M-PID, NS-PID and S-PID if available. Check CE marking where applicable. ",
    hi: 150,
    cur: "EUR",
    excludeMax: true,
  },
};
export const postalMarkets = new Set(
  "AE AR AT AU AZ BD BE BF BG BH BR BW BY CD CG CH CI CL CO CR CU CY CZ DE DJ DK DZ EE EG ES ET FI FR GA GB GE GH GN GR GY HK HR HU ID IE IL IN IR IT JO JP KE KG KH KP KR KW KY KZ LA LB LK LT LU LV MA MD MG ML MM MN MO MT MX MY MZ NE NG NL NO NP NZ OM PA PE PG PH PK PL PT QA RE RO RS RW SA SE SG SI SK SN SY TD TH TN TR TW UA UG UY UZ VN ZA".split(
    " ",
  ),
);
export const directMarkets = new Set(Object.keys(guides));
export const rules = [
  "EU150",
  "US60",
  "direct",
  "light",
  "post135",
  "post150",
] as const;
export type Rule = (typeof rules)[number];
export const areaMessages = {
  postcode: "Provide a valid five-digit postcode for this service",
  excluded: "Postcode excluded by the carrier",
  suspended: "Service marked unavailable for this destination",
  gb9: "Remote area · CNY 9 per parcel",
  us30: "Remote area · CNY 30 per parcel",
  us40: "Remote area · CNY 40 per parcel",
  verify: "Remote or military address · confirm coverage",
};
export type Area = keyof typeof areaMessages;
export function publicPolicy(rule: unknown, area: unknown) {
  return {
    ...(typeof rule === "string" && rules.some((x) => x === rule)
      ? { importRule: rule as Rule }
      : {}),
    ...(typeof area === "string" &&
    Object.prototype.hasOwnProperty.call(areaMessages, area)
      ? { area: area as Area }
      : {}),
  };
}
export function guideFor(country: string, currency: string) {
  const g = guides[country];
  if (country === "GB" && currency !== "GBP")
    return { ...g, hi: currency === "EUR" ? 150 : 155, cur: currency };
  if (g && g.cur === "EUR" && currency === "USD")
    return { ...g, hi: 155, cur: currency };
  return g;
}
export function rangeNote(g?: Guide) {
  if (!g) return "";
  return [
    g.lo ? (g.excludeMin ? "Over " : "At least ") + g.cur + " " + g.lo : "",
    g.hi ? (g.excludeMax ? "Below " : "Up to ") + g.cur + " " + g.hi : "",
    g.qty ? "Maximum " + g.qty + " units" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
export function extraNotes(country: string) {
  if (["SA", "JO", "BH", "KW", "QA", "IL", "AE"].includes(country))
    return "Use a physical address and accurate phone number. PO boxes are excluded.";
  if (
    "NG GH UG KE YT PK TZ RW AO MA SN MU RE MG SC ZM"
      .split(" ")
      .includes(country)
  )
    return "Check restrictions on phones, communications devices, antiques and jewellery.";
  return "";
}
export const euTrackedMarkets = new Set(
  "AT BE CY DE DK EE ES FI FR GR HR HU IE IT LU LV NL PL PT RO SE SI SK".split(
    " ",
  ),
);
export function postalNote(country: string, tracked = true) {
  if (country === "BR" && tracked)
    return "Tracked Packet requires a matching 11-digit CPF and a 6-digit HS code or an 8-digit NCM. The post office may collect a separate fee.";
  if (country === "NO")
    return "Supply VOEC where applicable to reduce duplicate taxation and clearance delays.";
  if (country === "SG")
    return "Confirm GST before dispatch. The postal and direct sheets differ.";
  if (guides[country]?.cur === "EUR")
    return (
      (tracked && euTrackedMarkets.has(country)
        ? "Tracked Packet orders up to €45 or US$50. "
        : "") +
      "Provide HS codes and verify IOSS. A postal clearance fee may apply even on low values."
    );
  if (["GA", "AR", "AU", "BR", "AZ", "PK", "TR", "CG"].includes(country))
    return "The local post office may collect a separate declaration fee even on low values. Confirm the amount with the destination post office.";
  return "Check recipient phone, postcode, HS codes, prohibited goods and any local clearance fees.";
}
export function referenceCharge(
  country: string,
  declared: number | null,
  scale: string,
  cadRate: string,
) {
  const g = guides[country];
  if (!g || !declared || scale !== "USD") return null;
  if (country === "CA") {
    if (!/^\d{1,2}(\.\d{1,6})?$/.test(cadRate) || +cadRate <= 0) return null;
    return Math.round(declared * Number(cadRate)) > 2000
      ? Math.round((declared * 18) / 100)
      : null;
  }
  return g.rate
    ? Math.max(
        Math.round((g.minimum ?? 0) * 100),
        Math.round((declared * Math.round(g.rate * 100)) / 10000),
      )
    : null;
}
