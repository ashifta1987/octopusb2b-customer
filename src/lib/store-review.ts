import {
  money,
  countryLabel,
  readHostedStore,
  type HostedStore,
} from "./hosted-store.ts";
import { selectedOffers, type Draft, type Review } from "./store-builder.ts";
import { assetUrl, blocks, projectPromo } from "./studio-content.ts";
import { themes } from "./store-design.ts";

const validStoreName = (name: string) => /[\p{L}\p{N}]/u.test(name);

export function launchChecks(d: Draft, review: Review, phase: string) {
  const selected = d.productIds.length;
  const priced =
    selected > 0 &&
    selected <= 20 &&
    new Set(d.productIds).size === selected &&
    review.live.length === selected &&
    review.live.every((p, i) => d.productIds[i] === p.id && !!d.prices[p.id]) &&
    !review.held.length &&
    !review.low.length;
  const contact = /^[^\s@<>?&#%]+@[^\s@<>?&#%]+\.[^\s@<>?&#%]+$/.test(
    d.email.trim(),
  );
  return [
    {
      label: "Store name",
      target: "setup-name",
      ok: validStoreName(d.name),
      fix: "Enter a store name using letters or numbers.",
    },
    {
      label: "Support and returns",
      target: contact ? "setup-returns" : "setup-support",
      ok: contact && !!d.returns.trim(),
      fix: !contact
        ? "Enter a valid public support email."
        : "Add a public returns policy.",
    },
    {
      label: "Selling destination",
      target: "setup-destination",
      ok: /^[A-Z]{2}$/.test(d.country),
      fix: "Choose a selling country and save the draft.",
    },
    {
      label: "Products and pricing",
      target: "setup-prices",
      ok: phase === "ready" && priced,
      fix:
        !selected || selected > 20
          ? "Select 1–20 eligible items in My Products."
          : phase !== "ready"
            ? "Wait for delivery quotes or retry the rate check."
            : "Review held items, delivery and the 15% minimum margin.",
    },
  ];
}

// Derive progress from the same checks used by the private review.
export function setupGuide(d: Draft, review: Review, phase: string, unavailable: boolean) {
  const checks = launchChecks(d, review, phase);
  const ready = checks.filter(c => c.ok).length;
  const guide = (target: string, action: string, hint: string) =>
    ({ ready, total: checks.length, target, action, hint });
  const [name, contact, destination, prices] = checks;
  if (!destination.ok) return guide(destination.target, "Choose destination", destination.fix);
  if (!d.productIds.length) return guide("agent-brand", "Start a design", "Choose a category and describe your look, or add individual products below.");
  if (d.productIds.length > 20)
    return guide("setup-products", "Review selection", "Check unavailable items and keep up to 20 products.");
  if (phase !== "ready") return guide(destination.target, "Check delivery", prices.fix);
  if (unavailable) return guide("agent-brand", "Rebuild selection", "Some items are unavailable for this destination. Review a fresh selection before saving.");
  if (!prices.ok) return guide(prices.target, "Check prices", prices.fix);
  if (!name.ok) return guide(name.target, "Name your store", name.fix);
  if (!contact.ok) return guide(contact.target, contact.target === "setup-support" ? "Add support email" : "Add returns policy", contact.fix);
  return guide("setup-review", "Go to review", "Review your saved website privately. Checkout stays off.");
}

// Rebuild in the saved order, using freshly rechecked My Products rows only.
// Never substitute another product when a selection disappears.
export function candidate(
  d: Draft,
  offers: unknown,
  eligible: ReadonlySet<string>,
): HostedStore | null {
  if (!validStoreName(d.name)) return null;
  const picks = selectedOffers(offers);
  if (
    !d.productIds.length ||
    d.productIds.length > 20 ||
    new Set(d.productIds).size !== d.productIds.length
  )
    return null;
  const products = [];
  for (const id of d.productIds) {
    const p = picks.get(id);
    if (!p || !eligible.has(id)) return null;
    const category = (p as { category?: unknown }).category;
    products.push({
      index: products.length + 1,
      title: p.title,
      seo: d.studio?.productSeo?.[id],
      description: d.studio?.copy[id] || p.description,
      collections:
        d.studio?.groups
          .filter((g) => g.ids.includes(id))
          .map((g) => g.title) ?? [],
      image: p.image,
      category,
      available: true,
      priceCents: d.prices[id],
    });
  }
  const result = readHostedStore({
    name: d.name.trim(),
    headline: d.headline.trim(),
    email: d.email.trim(),
    returns: d.returns.trim(),
    country: d.country,
    theme: d.theme,
    design: d.design,
    studio: d.studio
      ? {
          ...d.studio,
          promo: projectPromo(
            d.studio.promo,
            d.productIds.map((id) => ({ id })),
          ),
        }
      : undefined,
    products,
    checkoutEnabled: false,
  });
  return result?.products.every((p) => !!p.image) ? result : null;
}

type Field = { value: string; image?: string };
export type Difference = {
  label: string;
  before?: Field;
  after?: Field;
  changed: boolean;
};
function fields(s: HostedStore, handle?: string, labels?: string[]) {
  const output = new Map<string, Field>();
  function add(k: string, v?: string) {
    output.set(k, { value: v ?? "" });
  }
  function image(k: string, url?: string) {
    if (url) output.set(k, { value: k, image: url });
  }
  add("Store name", s.name);
  add("Headline", s.headline);
  add("Destination", countryLabel(s.country) + " · USD");
  add("Support email", s.email);
  add("Returns", s.returns);
  const d = s.design,
    c = s.studio;
  add(
    "Theme",
    d ? themes.find((t) => t.id === d.preset)?.name : "Classic · " + s.theme,
  );
  if (d) {
    add("Colours", [d.paper, d.accent].join(" / "));
    add(
      "Typography and layout",
      [d.font, d.frame, d.columns + " columns"].join(" · "),
    );
    add("Brand initials", d.mark);
    add("Hero", d.showHero ? "Shown" : "Hidden");
    add("Hero label", d.eyebrow);
    add("Collection heading", d.collection);
    add("Introduction", d.intro);
    add("Product categories", d.showCategories ? "Shown" : "Hidden");
    add("Description excerpts", d.showDetails ? "Shown" : "Hidden");
  }
  if (c?.logo) image("Logo", assetUrl(c.logo, handle));
  if (c?.banner) image("Banner", assetUrl(c.banner, handle));
  if (c?.promo && "slot" in c.promo) {
    add("Promotion style", c.promo.style);
    add("Promotion label", c.promo.label);
    add("Promotion headline", c.promo.heading);
    add("Featured product", s.products[c.promo.slot - 1]?.title);
  }
  add("Section order", (c?.order ?? blocks).join(" → "));
  add("Our story", c?.story);
  const menu = c?.pages?.filter((p) => p.enabled) ?? [];
  if (menu.length) add("Page menu", menu.map((p) => p.label).join(" → "));
  for (const page of menu) {
    add("Menu label · " + page.slug, page.label);
    add("Page content · " + page.slug, page.body);
  }
  add("Search indexing", c?.searchable ? "Allowed" : "Off");
  add("Search title", c?.seoTitle.trim() || s.name);
  add(
    "Search description",
    (c?.summary.trim() || s.headline || s.name)
      .replace(/\s+/g, " ")
      .slice(0, 160),
  );
  for (const p of s.products) {
    const slot = (labels?.[p.index-1] ?? "Product " + p.index) + " · ";
    add(slot + "Listing", p.title);
    add(slot+"Search title",p.seo?.title.trim());
    add(slot+"Search description",p.seo?.description.trim());
    add(slot + "Retail price", money(p.priceCents));
    image(slot + "Photo", p.image ?? undefined);
    add(slot + "Category", p.category);
    add(slot + "Description", p.description);
    add(slot + "Collections", p.collections?.join(" · "));
  }
  return output;
}
export function compareStore(
  live: HostedStore | null,
  next: HostedStore,
  handle?: string,
  labels?: {before:string[]; after:string[]},
): Difference[] {
  const before = live ? fields(live, handle, labels?.before) : new Map<string, Field>();
  const after = fields(next, undefined, labels?.after);
  const rows: Difference[] = [];
  for (const label of new Set([...after.keys(), ...before.keys()])) {
    const a = before.get(label),
      b = after.get(label);
    if (!a?.value && !b?.value) continue;
    const changed =
      a?.value !== b?.value ||
      a?.image?.split("/").pop() !== b?.image?.split("/").pop() ||
      (label.endsWith(" · Photo") && a?.image !== b?.image);
    rows.push({ label, before: a, after: b, changed });
  }
  return rows;
}
