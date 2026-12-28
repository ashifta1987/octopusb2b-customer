/**
 * Octopus Store Agent V1. A proposal is not a write or a published storefront.
 * Reuses the customer portal's delivery quotes and pricing functions.
 * Run only on the authenticated Store Builder's filtered dropshipping products.
 */
import { priceForMargin, priceProduct, MIN_MARGIN_BP, type Draft, type StoreProduct, type ShippingMap, type Theme } from "./store-builder.ts";
import { restyle, themes, readDesign, contrast, ink, type Design } from "./store-design.ts";
import { readStudio } from "./studio-content.ts";
import { picks } from "./store-marketing.ts";

export type StoreConcept = { name: string; headline: string; theme: Theme };
export type Preferences = { name: string; focus: string; count: number; marginBp: number; theme: Theme };
export type AgentLine = { id: string; title: string; category: string; image: string | null; price: number; marginBp: number; profit: number };
export type Proposal = {
  base: string; country: string; concept: StoreConcept; lines: AgentLine[];
  excluded: { title: string; reason: string }[]; draft: Draft;
  requestedCount: number; source: "rules" | "model-assisted";
};

const THEMES: Theme[] = ["sea", "rose", "lime", "clay"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const money = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= 999999999;
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const text = (s: unknown, max: number): string => {
  if (typeof s !== "string") throw Error("Invalid text");
  if (/[\x00-\x1f\x7f]/.test(s)) throw Error("Use single-line text");
  const val = clean(s);
  if (val.length > max || /[<>]/.test(val)) throw Error("Invalid text");
  // Store names/headlines should not reveal Octopus as supplier.
  if (/\boctopus\b|\bsanford\b/i.test(val)) throw Error("Choose your own store brand");
  return val;
};

export function validateConcept(value: unknown): StoreConcept {
  if (!value || typeof value !== "object") throw Error("Missing store concept");
  const v = value as Record<string, unknown>;
  if (Array.isArray(value) || Object.keys(v).some(k => !["name", "headline", "theme"].includes(k)))
    throw Error("Unexpected store concept fields");
  const name = text(v.name, 60);
  const headline = text(v.headline, 80);
  if (!name || !headline || !THEMES.includes(v.theme as Theme)) throw Error("Invalid store concept");
  return { name, headline, theme: v.theme as Theme };
}

export function visualBrief(value: string) {
  const brief = text(value, 240);
  if (brief.length < 3 || /@|https?:|www\.|(?:\d[\s()+.-]*){7}/i.test(brief))
    throw Error("Describe a style in 3–240 characters without links or contact details.");
  return brief;
}

export type Visuals = Pick<Design, "preset" | "accent" | "paper" | "font" | "frame" | "columns">;

// Only accept visual choices. Keep the merchant's content and visibility settings.
export function generatedLook(value: unknown, old?: Design) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
    Object.keys(value).some(k => !["preset","paper","accent","font","frame","columns"].includes(k)))
    throw Error("Unexpected design fields");
  const {preset, paper, accent, font, frame, columns} = value as Visuals;
  const theme = themes.find(t => t.id === preset);
  const design = theme && readDesign({...restyle(theme, old), paper, accent, font, frame, columns});
  if (!design) throw Error("Invalid design. Try generating again or use the guided option.");
  if (contrast(paper, accent) < 4.5) design.accent = ink(paper);
  return design;
}

export function validatePreferences(p: Preferences, products: StoreProduct[]): Preferences {
  const name = text(p.name, 60);
  const focus = text(p.focus, 100);
  if (focus && !products.some(x => clean(x.category) === focus)) throw Error("Select an available category");
  if (!Number.isInteger(p.count) || p.count < 1 || p.count > 20) throw Error("Choose 1 to 20 products");
  if (!Number.isInteger(p.marginBp) || p.marginBp < MIN_MARGIN_BP || p.marginBp > 7000) throw Error("Choose a margin from 15% to 70%");
  if (!THEMES.includes(p.theme)) throw Error("Choose an available theme");
  return { name, focus, count: p.count, marginBp: p.marginBp, theme: p.theme };
}

export function suggestedConcept(p: Preferences): StoreConcept {
  const focus = p.focus.toLowerCase();
  let name = "Everyday Edit";
  let headline = "Practical finds for your everyday life.";
  if (/kitchen|home|household/.test(focus)) { name = "Haven & Home"; headline = "Simple essentials for a more considered home."; }
  else if (/electronic|cable|tech|accessor/.test(focus)) { name = "Relay Goods"; headline = "Everyday accessories, thoughtfully selected."; }
  else if (/beauty|care/.test(focus)) { name = "Bloom & Co."; headline = "Make everyday care feel special."; }
  return validateConcept({ name: p.name || name, headline, theme: p.theme });
}

/** The proposal is replaced if local draft or quote inputs change before Apply. */
export function draftKey(draft: Draft): string {
  // The first draft and database JSON may have different object key order.
  // Array order still matters for products, page navigation and sections.
  return JSON.stringify(draft, (_key, value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
  });
}

export function prepareStore(input: {
  products: StoreProduct[];
  shipping: ShippingMap;
  phase: string;
  current: Draft;
  country: string;
  preferences: Preferences;
  modelConcept?: unknown;
  visuals?: Visuals;
  keepDesign?: boolean;
}): Proposal {
  const { products, shipping, phase, current, country } = input;
  if (phase !== "ready") throw Error("Wait for verified live delivery quotes");
  if (!/^[A-Z]{2}$/.test(country)) throw Error("Choose a selling country");
  if (!Number.isInteger(current.feeBp) || current.feeBp < 0 || current.feeBp > 2000) throw Error("Check the payment fee");
  const preferences = validatePreferences(input.preferences, products);
  const assisted = input.modelConcept !== undefined;
  const proposed = assisted ? validateConcept(input.modelConcept) : suggestedConcept(preferences);
  const concept = { ...proposed, theme: input.keepDesign && current.design ? current.theme : proposed.theme };
  if (preferences.name && concept.name !== preferences.name) throw Error("The agent cannot change your requested brand name");
  const sameMarket = current.country === country;
  const ordered = [...products].filter(p => !preferences.focus || clean(p.category) === preferences.focus)
    .sort((a, b) => {
      // Prefer an existing selection, then lower landed cost, then stable title.
      const prior = Number(sameMarket && current.productIds.includes(b.id)) - Number(sameMarket && current.productIds.includes(a.id));
      const cost = (p: StoreProduct) => (shipping.get(p.id)?.cents ?? Infinity) + p.goodsCents + p.handlingCents;
      return prior || (cost(a) - cost(b)) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
    });
  const lines: AgentLine[] = [], excluded: Proposal["excluded"] = [];
  const seen = new Set<string>();
  const prices: Record<string, number> = {};
  for (const p of ordered) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    const ship = shipping.get(p.id);
    let reason = "";
    if (!UUID.test(p.id) || !money(p.goodsCents) || !money(p.handlingCents)) reason = "Incomplete approved product data";
    else if (!p.image || !/^https:\/\//i.test(p.image)) reason = "Check the approved photo in My Products";
    else if (p.minQty !== 1) reason = "This pilot supports only single-unit orders";
    else if (!ship || !money(ship.cents)) reason = "Verified delivery price unavailable";
    if (reason) { excluded.push({ title: p.title, reason }); continue; }
    if (lines.length >= preferences.count) continue;
    const cost = p.goodsCents + p.handlingCents + ship!.cents;
    if (cost <= 0 || !money(cost)) { excluded.push({ title: p.title, reason: "Invalid delivered cost" }); continue; }
    const base = priceForMargin(cost, current.feeBp, preferences.marginBp);
    if (base == null || !money(base) || base <= 0) { excluded.push({ title: p.title, reason: "Margin is not achievable" }); continue; }
    // Round up to .99, never downward. Keep a valid manually set price in the same market.
    const rounded = Math.ceil((base + 1) / 100) * 100 - 1;
    const old = sameMarket ? current.prices[p.id] : undefined;
    const price = money(old) && old >= base ? old : rounded;
    if (!money(price) || price <= 0) { excluded.push({ title: p.title, reason: "Price outside supported range" }); continue; }
    const priced = priceProduct(p, { feeBp: current.feeBp, prices: { [p.id]: price } }, shipping);
    if (priced.state !== "ok" || priced.marginBp == null || priced.marginBp < preferences.marginBp || priced.profit == null) {
      excluded.push({ title: p.title, reason: "Price fails margin check" }); continue;
    }
    prices[p.id] = price;
    lines.push({ id: p.id, title: p.title, category: p.category, image: p.image, price, marginBp: priced.marginBp, profit: priced.profit });
  }
  const productIds = lines.map(x => x.id);
  // A classic theme alone cannot replace an existing Studio design. Resolve
  // the exact look once, then preview and save that same design.
  const recommended = picks(productIds, lines.map(item => ({
    ...item, priceCents: item.price, available: true,
  })));
  const preset = {
    sea: recommended?.group === "Technology" ? "module" : "harbour",
    rose: "muse", lime: "meadow", clay: "linen",
  }[concept.theme];
  const design = current.design && input.keepDesign
    ? current.design
    : assisted && input.visuals
      ? generatedLook(input.visuals, current.design)
      : restyle(themes.find(t => t.id === preset)!, current.design);
  const studio = current.studio && readStudio(current.studio, productIds);
  if (current.studio && !studio) throw Error("Check the current design and product selection in Store Studio.");
  const draft: Draft = {
    ...current, ...concept, design, studio, country, productIds, prices,
  };
  return {
    base: draftKey(current), country, concept, lines, excluded, draft,
    requestedCount: preferences.count, source: assisted ? "model-assisted" : "rules",
  };
}

/** A merchant review compares the exact proposal again. It cannot authorize any other operation. */
export function canApply(reviewed: Proposal, current: Proposal): boolean {
  return reviewed.lines.length > 0 && JSON.stringify(reviewed) === JSON.stringify(current);
}

/** Preview projection excludes product references, costs, margin, profit, account and internal metadata.
 * Private preview only, never a purchase offer. Do not add public routing without HQ review.
 */
export function previewStore(p: Proposal) {
  return {
    name: p.concept.name, headline: p.concept.headline, theme: p.concept.theme, country: p.country,
    currency: "USD", checkoutEnabled: false as const,
    items: p.lines.map(x => ({ title: x.title, category: x.category, image: x.image, price: x.price })),
  };
}
