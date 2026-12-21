import {
  areaMessages,
  guideFor,
  guides,
  rangeNote,
  postalNote,
  euTrackedMarkets,
  type Area,
  type Rule,
} from "./destination-guide";
export type { Rule } from "./destination-guide";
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

export type Freight = {
  importRule?: Rule;
  area?: Area;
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
  previous?: string;
  localCurrency?: string;
  cadRate?: string;
  voec?: "unknown" | "yes" | "no";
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
  const cur = guides[country]?.cur ?? "USD";
  const c = isEU
    ? d.currency
    : country === "GB" && ["USD", "EUR", "GBP"].includes(d.localCurrency ?? "")
      ? d.localCurrency!
      : cur;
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
    if (Number.isSafeInteger(qty) && qty > 0) units += qty;
    if (unit && Number.isSafeInteger(qty)) {
      const amount = unit * qty;
      goods += amount;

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
  const previous = d.previous ? decimal(d.previous) : 0;
  if (previous === null)
    error = "Enter a valid same-day amount in the declaration currency.";
  const cumulative = goods + (previous ?? 0);
  const over =
    !!zone &&
    goods > 0 &&
    (isEU
      ? c === "EUR"
        ? cumulative >= 15000
        : cumulative >= 15500
      : cumulative > 6000);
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
    country,
    cumulative,
    voec: d.voec,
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
    extrasUSD: zone ? extrasUSD : clearance,
    fx,
    separate: d.separate,
  };
}
export type Plan = ReturnType<typeof declaration>;
export function covered(p: Plan, r: Freight) {
  return (
    (p.zone === "US" && r.importRule === "US60") ||
    (p.zone === "EU" && r.importRule === "EU150") ||
    (!p.zone &&
      !!guides[p.country] &&
      (r.importRule === "direct" || r.importRule === "light"))
  );
}
export function exclusion(p: Plan, r: Freight): string {
  if (r.area === "excluded" || r.area === "suspended" || r.area === "postcode")
    return areaMessages[r.area] + ".";
  if (r.importRule === "post135" || r.importRule === "post150") {
    if (p.units > 99) return "Postal service accepts at most 99 units.";
    if (
      r.importRule === "post135" &&
      euTrackedMarkets.has(p.country) &&
      p.declared !== null &&
      p.declared > (p.c === "EUR" ? 4500 : 5000)
    )
      return "Tracked Packet exceeds the EU order limit of €45 or US$50.";
    const max = r.importRule === "post135" ? 135 : 150;
    if (p.c === "USD" && p.cumulative > max * 100)
      return "Postal daily value exceeds US$" + max + ".";
    return "";
  }
  if (!covered(p, r)) return "";
  if (p.zone && p.over) return limitMessage(p.country);
  const g = guideFor(p.country, p.c);
  if (!g) return "";
  if (r.importRule === "light" && p.country === "AU" && p.cumulative > 13500)
    return "Light Parcel exceeds US$135.";
  if (g.qty && p.units > g.qty)
    return "Maximum " + g.qty + " units for this service.";
  if (
    g.lo &&
    p.declared != null &&
    p.declared < Math.round(g.lo * 100) + (g.excludeMin ? 1 : 0)
  )
    return "Below the minimum. " + rangeNote(g) + ".";
  if (g.hi && p.cumulative >= Math.round(g.hi * 100) + (g.excludeMax ? 0 : 1))
    return "Value outside service limit. " + rangeNote(g) + ".";
  if (p.country === "NO" && p.voec === "no")
    return "A valid VOEC number is required for this service.";
  return "";
}
export const blocked = (p: Plan, r: Freight) => !!exclusion(p, r);
export function reasons(p: Plan, options: Freight[]) {
  return [...new Set(options.map((r) => exclusion(p, r)).filter(Boolean))].join(
    " ",
  );
}
export function projection(p: Plan, r: Freight) {
  if (
    !covered(p, r) ||
    p.error ||
    blocked(p, r) ||
    p.declared === null ||
    p.goodsUSD === null ||
    r.currency !== "USD" ||
    !Number.isSafeInteger(r.priceMinor) ||
    r.priceMinor <= 0 ||
    r.area
  )
    return null;
  const expected = guides[p.country]?.term;
  if (expected && r.dutyTerms && r.dutyTerms !== expected) return null;
  const extra = r.dutyTerms === "DDP" ? 0 : p.separate ? p.extrasUSD : null;
  if (extra === null) return null;
  const total = p.goodsUSD + r.priceMinor + extra;
  return Number.isSafeInteger(total)
    ? { total, extra, goods: p.goodsUSD, perUnit: Math.round(total / p.units) }
    : null;
}
export function terms(r: Freight, p?: Plan) {
  const postfix = r.area
    ? " · " + areaMessages[r.area] + ". Confirm coverage and inclusion."
    : "";
  const explicit =
    r.dutyTerms === "DDP"
      ? "DDP · Seller handles import duties"
      : r.dutyTerms === "DAP"
        ? "DAP · Buyer handles import clearance"
        : "";
  const postal = r.importRule === "post135" || r.importRule === "post150";
  const mode = postal
    ? "DAP"
    : p && covered(p, r)
      ? guides[p.country]?.term
      : undefined;
  if (explicit && mode && r.dutyTerms !== mode)
    return "Terms conflict · confirm with the carrier" + postfix;
  if (postal)
    return (
      "Postal DAP · Recipient pays duties and local clearance · 99 units maximum · daily CNY 1,000 (card reference US$" +
      (r.importRule === "post135" ? 135 : 150) +
      "). " +
      postalNote(p?.country ?? "", r.importRule === "post135") +
      postfix
    );
  if (explicit) return explicit + postfix;
  if (mode)
    return (
      (mode === "DDP"
        ? "Carrier DDP · Sender pays. Confirm whether included in freight."
        : "Carrier DDU · Recipient pays import charges.") + postfix
    );
  return "Duties unconfirmed" + postfix;
}
export function summary(p: Plan, r: Freight) {
  if (blocked(p, r)) return exclusion(p, r);
  if (p.error) return p.error;
  const t = terms(r, p);
  if (!covered(p, r))
    return (
      t +
      (r.importRule?.startsWith("post")
        ? ""
        : " · Check service limits and fees separately.")
    );
  const landed = projection(p, r);
  const max =
    p.zone === "US"
      ? "$60 declared limit"
      : p.zone === "EU"
        ? "Under €150 or US$155"
        : p.country === "AU" && r.importRule === "light"
          ? "Up to USD 135"
          : rangeNote(guideFor(p.country, p.c));
  const detail = landed
    ? "Estimated landed cost " +
      money(landed.total, "USD") +
      " · " +
      money(landed.perUnit, "USD") +
      " per unit"
    : "Freight only" + (max ? " · " + max : "");
  return t + " · " + detail;
}
