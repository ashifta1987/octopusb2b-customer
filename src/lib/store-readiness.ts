import { MIN_MARGIN_BP, priceForMargin, priceProduct, type Draft, type StoreProduct } from "./store-builder.ts";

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
};
export type InventoryReport = {
  revision: number;
  checkedAt: number;
  lines: InventoryLine[];
};
export type InventoryResult = { report: InventoryReport } | { error: string };
export const checkLifetime = 5 * 60 * 1000;

export function inspectLine(d: Draft, p: StoreProduct, delivery: number | null): InventoryLine {
  const line = {
    id: p.id, title: p.title, retail: d.prices[p.id] ?? 0, delivery: null,
    cost: null, margin: null, minimum: null,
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
  return a.revision === b.revision && JSON.stringify(a.lines) === JSON.stringify(b.lines);
}

export function verified(report: InventoryReport | undefined, draft: Draft, now = Date.now()) {
  return !!report && Array.isArray(report.lines) && Number.isSafeInteger(report.checkedAt) && now >= report.checkedAt &&
    now - report.checkedAt < checkLifetime && report.lines.length > 0 && report.lines.length <= 20 &&
    report.lines.length === draft.productIds.length &&
    report.lines.every((line, i) => !!line && !line.issue && line.id === draft.productIds[i] &&
      line.retail === draft.prices[line.id] && line.margin !== null && line.margin >= MIN_MARGIN_BP);
}

// A proposal can only raise a missing or insufficient price. It cannot remove a product.
export function priceFix(draft: Draft, checked: InventoryReport, latest: InventoryReport) {
  if (!unchanged(checked, latest) ||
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
