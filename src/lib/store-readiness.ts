import { MIN_MARGIN_BP, priceForMargin, priceProduct, type Draft, type StoreProduct } from "./store-builder.ts";

export type DeliveryTerms = {
  serviceCode: string;
  serviceName: string;
  daysMin: number | null;
  daysMax: number | null;
  dutyTerms: "DDP" | "DAP" | null;
};

export type InventoryLine = {
  id: string;
  title: string;
  issue: string;
  retail: number;
  delivery: number | null;
  cost: number | null;
  margin: number | null;
  minimum: number | null;
  listing?: string;
  shippingLimit?: number | null;
  terms?: DeliveryTerms;
};
export type InventoryReport = {
  revision: number;
  country: string;
  postcode: string;
  feeBp: number;
  checkedAt: number;
  lines: InventoryLine[];
};
export type InventoryResult = { report: InventoryReport } | { error: string };
export const checkLifetime = 5 * 60 * 1000;

// The same whole-cent fee and margin rounding as priceProduct. Never use a ceiling as a rate.
export function shippingLimit(retail: number, goods: number, handling: number, feeBp: number) {
  if (![retail,goods,handling,feeBp].every(x => Number.isSafeInteger(x) && x >= 0 && x <= 999999999)
      || !retail || !goods || feeBp > 2000) return null;
  const limit = retail - goods - handling - Math.ceil(retail * feeBp / 10000)
    - Math.ceil(retail * MIN_MARGIN_BP / 10000);
  return Math.max(0,limit);
}

export function inspectLine(d: Draft, p: StoreProduct, delivery: number | null): InventoryLine {
  const line = {
    id: p.id, title: p.title, retail: d.prices[p.id] ?? 0, delivery: null,
    cost: null, margin: null, minimum: null,
    shippingLimit: shippingLimit(d.prices[p.id], p.goodsCents, p.handlingCents, d.feeBp),
  };
  if (!delivery || !Number.isSafeInteger(delivery) || delivery < 0 || delivery > 999999999)
    return {...line, issue:"Delivery quote unavailable"};
  const check = priceProduct(p, d, new Map([[p.id, {cents:delivery,daysMin:null,daysMax:null}]]));
  if (check.cost == null || check.cost > 999999999)
    return {...line, issue:"Delivered cost unavailable"};
  const floor = priceForMargin(check.cost, d.feeBp, MIN_MARGIN_BP);
  if (!floor || floor > 999999999 || line.retail > 999999999)
    return {...line, issue:"Price outside supported range"};
  const ok = check.state === "ok";
  return {
    ...line, delivery, cost:check.cost, margin:check.marginBp,
    listing: JSON.stringify([p.image,p.description,p.category,p.goodsCents,p.handlingCents]),
    minimum: ok ? null : floor,
    issue: ok ? "" : check.state === "no_price" ? "Price missing" : "Below 15% margin",
  };
}

export function unchanged(a: InventoryReport, b: InventoryReport) {
  return a.revision === b.revision && a.country === b.country && a.postcode === b.postcode &&
    a.feeBp === b.feeBp && JSON.stringify(a.lines) === JSON.stringify(b.lines);
}

export function verified(report: InventoryReport | undefined, draft: Draft, now = Date.now()) {
  return !!report && report.country === draft.country && report.feeBp === draft.feeBp &&
    typeof report.postcode === "string" && Array.isArray(report.lines) && Number.isSafeInteger(report.checkedAt) && now >= report.checkedAt &&
    now - report.checkedAt < checkLifetime && report.lines.length > 0 && report.lines.length <= 20 &&
    report.lines.length === draft.productIds.length &&
    report.lines.every((line, i) => !!line && !line.issue && line.id === draft.productIds[i] &&
      line.retail === draft.prices[line.id] && Number.isSafeInteger(line.retail) && line.retail > 0 &&
      line.delivery !== null && Number.isSafeInteger(line.delivery) && line.delivery > 0 &&
      line.cost !== null && Number.isSafeInteger(line.cost) && line.cost >= line.delivery &&
      line.margin !== null && Number.isSafeInteger(line.margin) && line.margin >= MIN_MARGIN_BP &&
      !!line.terms?.serviceCode && !!line.terms.serviceName);
}

// A proposal can only raise a missing or insufficient price. It cannot remove a product.
export function priceFix(draft: Draft, checked: InventoryReport, latest: InventoryReport) {
  if (checked.country !== draft.country || checked.feeBp !== draft.feeBp || !unchanged(checked, latest) ||
      latest.lines.length !== draft.productIds.length) return null;
  const prices = { ...draft.prices };
  let changed = false;
  for (const [i,line] of latest.lines.entries()) {
    if (line.id !== draft.productIds[i] || line.retail !== (prices[line.id] ?? 0)) return null;
    if (!line.issue) continue;
    if (!line.minimum || !Number.isSafeInteger(line.minimum) || line.minimum <= line.retail || line.minimum > 999999999) return null;
    prices[line.id] = line.minimum;
    changed = true;
  }
  return changed ? prices : null;
}
