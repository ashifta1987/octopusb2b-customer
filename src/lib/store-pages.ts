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
