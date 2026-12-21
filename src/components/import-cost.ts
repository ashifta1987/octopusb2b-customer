// Indicative customs calculations. Money is integer minor units. Never generate
// an order, set a carrier term or change the live quote with these assumptions.
const regions = new Intl.DisplayNames(["en"], {
  type: "region",
  fallback: "none",
});
const eu = new Set(
  "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(
    " ",
  ),
);
export function market(country: string) {
  return country === "US" ? "US" : eu.has(country) ? "EU" : null;
}
export type Rule = "US60" | "EU150";
export type Freight = {
  importRule?: Rule;
  dutyTerms?: string | null;
  currency: string;
  priceMinor: number;
};
export type Line = {
  description: string;
  hs: string;
  origin: string;
  units: string;
  unit: string;
  tariff: string;
};
export const newLine = (): Line => ({
  description: "",
  hs: "",
  origin: "CN",
  units: "1",
  unit: "",
  tariff: "",
});
export type Declaration = {
  lines: Line[];
  clearance: string;
  vatMode: "unknown" | "paid" | "due" | "replacement";
  vat: string;
  fx: string;
  currency: "EUR" | "USD";
  separate: boolean;
};
export const emptyDeclaration = (): Declaration => ({
  lines: [newLine()],
  clearance: "",
  vatMode: "unknown",
  vat: "",
  fx: "",
  currency: "EUR",
  separate: false,
});
export function money(n: number, c: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: c,
  }).format(n / 100);
}
const decimal = (n: string) =>
  /^\d{1,7}(?:\.\d{1,2})?$/.test(n) ? Math.round(Number(n) * 100) : null;
const norm = (s: string) =>
  s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
export const limitMessage = (country: string) =>
  country === "US"
    ? "Declared value exceeds the $60 maximum for this service. Request a manual quote."
    : "This service requires a declared value below €150 or US$155, depending on declaration currency. Request a manual quote.";
export function declaration(country: string, d: Declaration) {
  const zone = market(country);
  const isEU = zone === "EU";
  const c = isEU ? d.currency : "USD";
  const keys = new Set<string>();
  let goods = 0,
    units = 0,
    tariff = 0,
    missing = false,
    unknownRate = false,
    error = "";
  const blank = d.lines.length === 1 && !d.lines[0].unit;
  if (!d.lines.length || d.lines.length > 50)
    error = "Use 1 to 50 declaration lines.";
  for (const line of d.lines) {
    const qty = Number(line.units),
      unit = decimal(line.unit),
      rate = decimal(line.tariff);
    const hs = line.hs.trim().replace(/[. ]/g, "");
    const name = norm(line.description),
      origin = line.origin.trim().toUpperCase();
    if (!/^\d{1,5}$/.test(line.units) || qty < 1)
      error = "Enter a whole quantity between 1 and 99,999.";
    if (unit === null || unit < 1) {
      missing = true;
      if (!blank)
        error =
          "Enter a positive unit value with up to two decimals on each line.";
    }
    if ((line.hs || d.lines.length > 1) && !/^\d{6,10}$/.test(hs))
      error = "Enter 6 to 10 HS digits for each product.";
    if (d.lines.length > 1 && !name)
      error = "Describe each product to group customs items.";
    if (
      !/^[A-Z]{2}$/.test(origin) ||
      regions.of(origin) === undefined ||
      origin === "ZZ"
    )
      error = "Use a two-letter origin code for each product.";
    if (!isEU && line.tariff && (rate === null || rate > 100000))
      error = "Enter a confirmed tariff from 0 to 1,000% or leave it blank.";
    if (rate === null) unknownRate = true;
    keys.add(JSON.stringify([hs.slice(0, 6), name, origin]));
    if (unit && Number.isSafeInteger(qty)) {
      const amount = unit * qty;
      goods += amount;
      units += qty;
      if (!isEU && rate !== null) {
        if (!Number.isSafeInteger(amount * rate))
          error = "Check the declared values and rates.";
        else tariff += Math.round((amount * rate) / 10000);
      }
    }
  }
  const fx =
    isEU && /^\d{1,3}(?:\.\d{1,6})?$/.test(d.fx) && Number(d.fx) > 0
      ? Number(d.fx)
      : null;
  if (isEU && d.fx && !fx)
    error =
      "Enter a positive USD per EUR exchange rate with up to six decimals.";
  const clearance = decimal(d.clearance);
  if (d.clearance && clearance === null) error = "Check the clearance charge.";
  const vat =
    d.vatMode === "paid" ? 0 : d.vatMode === "unknown" ? null : decimal(d.vat);
  if (
    isEU &&
    (d.vatMode === "due" || d.vatMode === "replacement") &&
    d.vat &&
    vat === null
  )
    error = "Check the VAT amount.";
  const declared = missing ? null : goods;
  const over =
    !!zone &&
    goods > 0 &&
    (isEU ? (c === "EUR" ? goods >= 15000 : goods >= 15500) : goods > 6000);
  const count = keys.size;
  const duty = isEU ? count * 300 : missing || unknownRate ? null : tariff;
  const handling = isEU ? count * 200 : 0;
  const replacement =
    isEU && d.vatMode === "replacement"
      ? missing
        ? null
        : Math.round((goods * 2) / 100)
      : 0;
  const euroCharges =
    isEU && vat !== null && clearance !== null
      ? count * 500 + vat + clearance
      : null;
  // A missing input is unresolved, never silently zero. Convert only after summing.
  const extrasUSD = isEU
    ? euroCharges === null || replacement === null || !fx
      ? null
      : Math.round((euroCharges + (c === "EUR" ? replacement : 0)) * fx) +
        (c === "USD" ? replacement : 0)
    : duty === null || clearance === null
      ? null
      : duty + clearance;
  const goodsUSD =
    declared === null
      ? null
      : c === "USD"
        ? declared
        : fx
          ? Math.round(declared * fx)
          : null;
  return {
    zone,
    c,
    count,
    units,
    error,
    over,
    declared,
    goodsUSD,
    duty,
    handling,
    clearance,
    vat,
    replacement,
    extrasUSD,
    fx,
    separate: d.separate,
  };
}
export type Plan = ReturnType<typeof declaration>;
export function covered(p: Plan, r: Freight) {
  return (
    (p.zone === "US" && r.importRule === "US60") ||
    (p.zone === "EU" && r.importRule === "EU150")
  );
}
export const blocked = (p: Plan, r: Freight) => covered(p, r) && p.over;
export function projection(p: Plan, r: Freight) {
  if (
    !covered(p, r) ||
    p.error ||
    p.over ||
    p.declared === null ||
    p.goodsUSD === null ||
    r.currency !== "USD" ||
    !Number.isSafeInteger(r.priceMinor) ||
    r.priceMinor <= 0
  )
    return null;
  const extra = r.dutyTerms === "DDP" ? 0 : p.separate ? p.extrasUSD : null;
  if (extra === null) return null;
  const total = p.goodsUSD + r.priceMinor + extra;
  return Number.isSafeInteger(total)
    ? { total, extra, goods: p.goodsUSD, perUnit: Math.round(total / p.units) }
    : null;
}
export function terms(r: Freight) {
  return r.dutyTerms === "DDP"
    ? "DDP · Seller handles import duties"
    : r.dutyTerms === "DAP"
      ? "DAP · Buyer handles import clearance"
      : "Duties unconfirmed";
}
export function summary(p: Plan, r: Freight) {
  if (!p.zone) return terms(r);
  if (!covered(p, r))
    return terms(r) + " · Check service limits and fees separately.";
  if (p.over) return limitMessage(p.zone);
  if (p.error) return p.error;
  const landed = projection(p, r);
  const max = p.zone === "US" ? "$60 declared limit" : "Under €150 or US$155";
  const detail = landed
    ? "Estimated landed cost " +
      money(landed.total, "USD") +
      " · " +
      money(landed.perUnit, "USD") +
      " per unit"
    : "Freight only · " + max;
  return terms(r) + " · " + detail;
}
