/** Sending store builder products to the merchant's Shopify store. Pure helpers, no requests. Store prices are in the shop's own currency. */
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => v && typeof v === "object" && !Array.isArray(v) ? v as Obj : {};
const list = (v: unknown) => (Array.isArray(v) ? v : []).map(obj);

/** US cents to the shop's smallest unit, rounded up so the merchant's margin is kept. `rate` is shop currency for one US dollar. */
export function shopPrice(cents: number, rate: number, exponent: number): number | null {
  const exact = cents * rate * 10 ** (exponent - 2);
  return cents > 0 && rate > 0 && Number.isFinite(exact) ? Math.ceil(exact - 1e-6) : null;
}

export function shopMoney(minor: number, currency: string, exponent: number) {
  return currency + " " + (minor / 10 ** exponent).toFixed(exponent);
}

/** The listing to save: the merchant's own text and photos stay as they are, only the price changes. Always a draft. */
export function listingFor(state: Obj, priceMinor: number) {
  const saved = state.listing_saved === true;
  return {
    title: state.title ?? "", description: state.description ?? "", image_urls: state.image_urls ?? [],
    vendor: state.vendor ?? null, product_type: state.product_type ?? null, collection: state.collection ?? null, tags: state.tags ?? [],
    handle: state.handle ?? null, seo_title: state.seo_title ?? null, seo_description: state.seo_description ?? null,
    publish_as: "draft", sync_stock: state.sync_stock !== false, sync_price: state.sync_price !== false, price_mode: "manual",
    // A sold-out variant reads as not included. Saving that would drop it for good, so a saved choice is left alone.
    variants: list(state.variants).filter(v => !saved || v.stock_status !== "out").map(v => ({
      variant_id: v.variant_id, include: saved ? v.include !== false : true,
      store_sku: v.store_sku === v.model_no ? null : v.store_sku ?? null, price_minor: priceMinor, compare_at_minor: null,
    })),
  };
}

/** Our own words for a refusal. The database's text can name models or internal rules. */
export function shopifyProblem(code: string): string {
  if (/^KYC/.test(code)) return "Verify your company before sending products to Shopify.";
  if (/^(FORBIDDEN|ROLE|NOT_ALLOWED)/.test(code)) return "Your role cannot send products. Ask your company owner.";
  if (/^PLAN/.test(code)) return "Your plan does not allow this. Check your dropshipping plan.";
  if (/^(FEATURE_OFF|DROPSHIP_)/.test(code)) return "Sending to Shopify is not switched on for your company.";
  if (/^STORE_NOT_CONNECTED/.test(code)) return "Connect your Shopify store first.";
  if (/^TEXT_CHECK/.test(code)) return "The title or description names a supplier, a model number or Octopus.";
  if (/^OUT_OF_STOCK/.test(code)) return "Out of stock.";
  if (/^BELOW_MIN/.test(code)) return "The price is below the minimum margin in your pricing rules.";
  if (/^(NOT_AVAILABLE|NOT_FOUND)/.test(code)) return "This product is no longer available.";
  if (/^NEEDS_FX/.test(code)) return "There is no exchange rate for your store's currency.";
  if (/^(NO_ROUTE|NO_RATE|NO_PRICE|NO_RULE|NEEDS_|MISSING_)/.test(code)) return "Octopus has no confirmed delivery cost to your main market.";
  return "Shopify needs this listing checked first.";
}
