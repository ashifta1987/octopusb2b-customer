import { selectedOffers, type Draft } from "./store-builder.ts";
import { checkLifetime, verified, type InventoryReport } from "./store-readiness.ts";

export type AccountReview = {
  checkedAt: number;
  revision: number;
  companyVerified: boolean;
  dropshippingActive: boolean;
  productsSelected: boolean;
  storeDetails: boolean;
  country: string;
};
export type AccountResult = { review: AccountReview } | {
  error: "session" | "owner" | "unavailable" | "draft";
};

export function draftChecks(draft: Draft, products: unknown) {
  const offers = selectedOffers(products);
  const ids = draft.productIds;
  return {
    productsSelected: ids.length > 0 && ids.length <= 20 && new Set(ids).size === ids.length &&
      ids.every(id => offers.has(id) && Number.isSafeInteger(draft.prices[id]) && draft.prices[id] > 0),
    storeDetails: /[\p{L}\p{N}]/u.test(draft.name) && /^[A-Z]{2}$/.test(draft.country) &&
      /^[^\s@<>?&#%]+@[^\s@<>?&#%]+\.[^\s@<>?&#%]+$/.test(draft.email.trim()) && !!draft.returns.trim(),
    country: draft.country,
  };
}

export type ReviewPath = "existing" | "new";
export const routes = {
  existing: {
    label: "Existing account",
    instruction: "Identify the business that will receive payments and its authorised administrator. Ask Octopus to confirm Partner Connections access before granting consent.",
    connection: "Partner approval, registered return address and merchant consent",
  },
  new: {
    label: "New account",
    instruction: "Prepare the registered business details and identify the authorised representative. Octopus must confirm the account model and eligibility before onboarding begins.",
    connection: "Account model, regional eligibility and onboarding invitation",
  },
} as const;

// Report only Octopus evidence. Neither a local rehearsal nor a direct business
// payment proves access to accept payments for a different merchant.
export function paymentPlan(account: AccountReview, draft: Draft, inventory: InventoryReport | undefined,
  path: ReviewPath, now = Date.now()) {
  if (!Number.isSafeInteger(account.checkedAt) || now < account.checkedAt ||
      now - account.checkedAt >= checkLifetime || account.country !== draft.country) return null;
  const checks = [
    {label:"Owner access", pass:true, fix:""},
    {label:"Octopus business verification", pass:account.companyVerified, fix:"Review company verification in your account."},
    {label:"Dropshipping service", pass:account.dropshippingActive, fix:"Check dropshipping access with your administrator."},
    {label:"Store details", pass:account.storeDetails, fix:"Save the store name, destination, support email and returns policy."},
    {label:"Selected products", pass:account.productsSelected, fix:"Check availability in My Products and save a price for each selected product."},
    {label:"Stock and delivery", pass:inventory?.revision === account.revision && verified(inventory,draft,now),
      fix:"Run Check stock and prices on this saved draft."},
  ];
  const pending = [
    routes[path].connection,
    "Merchant verification and active payment methods for this business",
    "Payment notifications, refunds and fulfilment tested together",
    "Separate release approval",
  ];
  return {
    checks, pending, passed:checks.filter(c=>c.pass).length,
    next:checks.find(c=>!c.pass)?.fix || routes[path].instruction,
    checkout:false as const, provider:"unverified" as const,
  };
}

// Only fixed labels and non-sensitive market information go into the handoff.
export function reviewNotes(review: AccountReview, plan: NonNullable<ReturnType<typeof paymentPlan>>, path: ReviewPath) {
  return [
    "OctopusB2B · Merchant payment review",
    "Checked " + new Date(review.checkedAt).toISOString(),
    "Draft " + review.revision + " · " + (/^[A-Z]{2}$/.test(review.country) ? review.country : "Market pending") + " · USD",
    "Airwallex · " + routes[path].label,
    ...plan.checks.map(c=>(c.pass ? "Checked · " : "Review · ") + c.label),
    ...plan.pending.map(p=>"Pending · " + p),
    "Airwallex access unverified. Checkout off. No authorisation requested.",
  ].join("\n");
}
