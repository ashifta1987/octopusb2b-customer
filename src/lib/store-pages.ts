export const pageNames = {
  about: "About Us",
  faq: "FAQs",
  shipping: "Shipping Policy",
  contact: "Contact",
} as const;
export type Slug = keyof typeof pageNames;
export type StorePage = {
  slug: Slug;
  label: string;
  body: string;
  enabled: boolean;
};
export const slugs = Object.keys(pageNames) as Slug[];
export const isSlug = (v: unknown): v is Slug =>
  typeof v === "string" && Object.hasOwn(pageNames, v);
export function readPages(v: unknown): StorePage[] | undefined {
  if (!Array.isArray(v) || v.length > 4) return;
  const pages: StorePage[] = [];
  for (const p of v) {
    if (
      !p ||
      !isSlug(p.slug) ||
      pages.some((x) => x.slug === p.slug) ||
      typeof p.enabled !== "boolean" ||
      typeof p.label !== "string" ||
      !p.label.trim() ||
      p.label.length > 32 ||
      /[<>\x00-\x1f\x7f]/.test(p.label) ||
      typeof p.body !== "string" ||
      p.body.length > 2200 ||
      /[<>\x00-\x09\x0b-\x1f\x7f]/.test(p.body) ||
      (p.enabled && !p.body.trim())
    )
      return;
    pages.push({
      slug: p.slug,
      label: p.label,
      body: p.body,
      enabled: p.enabled,
    });
  }
  return pages;
}
export function editablePages(pages: StorePage[] = []): StorePage[] {
  return [
    ...pages,
    ...slugs
      .filter((slug) => !pages.some((p) => p.slug === slug))
      .map((slug) => ({
        slug,
        label: pageNames[slug],
        body: "",
        enabled: false,
      })),
  ];
}
export function movePage(pages: StorePage[], index: number, offset: number) {
  const list = [...pages];
  if (!list[index] || !list[index + offset]) return pages;
  list.splice(index + offset, 0, ...list.splice(index, 1));
  return list;
}
export function pageLink(handle: string, slug: Slug) {
  return "/s/" + handle + "/pages/" + slug;
}
export function faqEntry(text: string) {
  const i = text.indexOf("?");
  return i > 0 && text.slice(i + 1).trim()
    ? { question: text.slice(0, i + 1), answer: text.slice(i + 1).trim() }
    : null;
}

/** Merchant-editable starter text. This option never calls a model. */
export function starterPages(): StorePage[] {
  const body: Record<Slug, string> = {
    about:
      "Browse our collection to see each item up close. If you need a detail that isn’t listed, tell us what you’d like to know.",
    faq: "Where can I find a price? Open the product page to see the listed price in US dollars.\nHow do I check availability? Email us with the product name and your delivery destination.\nCan I pay here? This is a catalogue. We do not take payments on this website.",
    shipping:
      "For a delivery estimate, email us the item name, destination city and postal code if applicable. We can check availability and confirm the delivery options for your area.",
    contact:
      "Have a question about an item? Email us with its name and the details you need. For delivery enquiries, include your destination. Please leave out payment information.",
  };
  return slugs.map((slug) => ({
    slug,
    label: pageNames[slug],
    enabled: true,
    body: body[slug],
  }));
}

export type PageUsage = {
  remaining: number;
  limit: number;
  resetsAt: number | null;
  retryAt: number | null;
  sharedBusy: boolean;
};
export function readUsage(input: unknown): PageUsage | null {
  if (!input || typeof input !== "object") return null;
  const x = input as PageUsage;
  const date = (v: unknown) =>
    v === null ||
    (typeof v === "number" &&
      Number.isSafeInteger(v) &&
      v > 0 &&
      v < 8640000000000000);
  if (
    !Number.isSafeInteger(x.limit) ||
    x.limit < 1 ||
    !Number.isSafeInteger(x.remaining) ||
    x.remaining < 0 ||
    x.remaining > x.limit ||
    !date(x.resetsAt) ||
    !date(x.retryAt) ||
    typeof x.sharedBusy !== "boolean" ||
    (x.remaining === 0 || x.sharedBusy) !== (x.retryAt !== null)
  )
    return null;
  return {
    remaining: x.remaining,
    limit: x.limit,
    resetsAt: x.resetsAt,
    retryAt: x.retryAt,
    sharedBusy: x.sharedBusy,
  };
}
export function pageSuggestions(
  raw: unknown,
  target?: Slug,
): StorePage[] | undefined {
  const keys = target === undefined ? slugs : [target];
  if (
    !raw ||
    typeof raw !== "object" ||
    !keys.every(isSlug) ||
    Object.keys(raw).length !== keys.length
  )
    return;
  const body = raw as Record<Slug, string>;
  return readPages(
    keys.map((slug) => ({
      slug,
      label: pageNames[slug],
      body: body[slug],
      enabled: true,
    })),
  );
}
export function usePageText(pages: StorePage[], suggestions: StorePage[]) {
  return pages.map((p) => {
    const match = suggestions.find((s) => s.slug === p.slug);
    return match ? { ...p, body: match.body, enabled: true } : p;
  });
}
