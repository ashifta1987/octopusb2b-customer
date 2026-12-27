import { readPages, type StorePage } from "./store-pages.ts";
export const blocks = [
  "hero",
  "banner",
  "story",
  "collections",
  "products",
] as const;
export type Block = (typeof blocks)[number];
export const styles = ["spotlight", "editorial", "ribbon"] as const;
export type Promo = {
  style: (typeof styles)[number];
  heading: string;
  label: string;
} & ({ product: string } | { slot: number });
export function readPromo(
  value: unknown,
  selected?: string[],
): Promo | undefined {
  if (!value || typeof value !== "object") return;
  const v = value as Record<string, unknown>;
  if (
    !styles.some((x) => x === v.style) ||
    !plain(v.heading, 80) ||
    !v.heading.trim() ||
    !plain(v.label, 36)
  )
    return;
  const base = {
    style: v.style as Promo["style"],
    heading: v.heading,
    label: v.label,
  };
  if (selected)
    return validId(v.product) && selected.includes(v.product)
      ? { ...base, product: v.product }
      : undefined;
  return typeof v.slot === "number" &&
    Number.isInteger(v.slot) &&
    v.slot >= 1 &&
    v.slot <= 20
    ? { ...base, slot: v.slot }
    : undefined;
}
export function projectPromo(
  value: Promo | undefined,
  items: readonly { id: string }[],
): Promo | undefined {
  if (!value || !("product" in value)) return;
  const slot = items.findIndex((p) => p.id === value.product) + 1;
  return readPromo({ ...value, slot });
}
export type Content = {
  promo?: Promo;
  pages?: StorePage[];
  order: Block[];
  logo: string;
  banner: string;
  story: string;
  seoTitle: string;
  summary: string;
  searchable: boolean;
};
export type ProductSeo = { title: string; description: string };
export function readProductSeo(x: unknown): ProductSeo | undefined {
  if (!x || typeof x !== "object" || Array.isArray(x)) return;
  const s = x as ProductSeo;
  if (!plain(s.title, 65) || !plain(s.description, 160)) return;
  return { title: s.title, description: s.description };
}
export type StudioContent = Content & {
  productSeo?: Record<string, ProductSeo>;
  groups: { title: string; ids: string[] }[];
  copy: Record<string, string>;
};
export const freshContent = (): StudioContent => ({
  order: [...blocks],
  logo: "",
  banner: "",
  story: "",
  seoTitle: "",
  summary: "",
  searchable: false,
  groups: [],
  copy: {},
});
export const validId = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
export const plain = (x: unknown, max: number): x is string =>
  typeof x === "string" && x.length <= max && !/[<>\x00-\x1f\x7f]/.test(x);
export function readContent(
  x: unknown,
  selected?: string[],
): Content | undefined {
  if (!x || typeof x !== "object") return;
  const c = x as Content;
  const pages = readPages(c.pages);
  if (c.pages !== undefined && !pages) return;
  if (
    !Array.isArray(c.order) ||
    c.order.length !== 5 ||
    !blocks.every((b) => c.order.includes(b)) ||
    typeof c.searchable !== "boolean" ||
    !plain(c.story, 500) ||
    !plain(c.seoTitle, 65) ||
    !plain(c.summary, 160) ||
    ![c.logo, c.banner].every((i) => i === "" || validId(i))
  )
    return;
  const promo = readPromo(c.promo, selected);
  return {
    ...(promo ? { promo } : {}),
    ...(pages ? { pages } : {}),
    order: c.order,
    logo: c.logo,
    banner: c.banner,
    story: c.story,
    seoTitle: c.seoTitle,
    summary: c.summary,
    searchable: c.searchable,
  };
}
export function readStudio(
  x: unknown,
  selected: string[],
): StudioContent | undefined {
  const c = readContent(x, selected);
  if (!c) return;
  const s = x as StudioContent;
  if (
    !s.copy ||
    typeof s.copy !== "object" ||
    Array.isArray(s.copy) ||
    !Array.isArray(s.groups) ||
    s.groups.length > 8
  )
    return;
  const allowed = (id: string) => validId(id) && selected.includes(id);
  const copy: Record<string, string> = {};
  for (const [id, text] of Object.entries(s.copy).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    if (!plain(text, 800)) return;
    if (allowed(id) && text.trim()) copy[id] = text;
  }
  if (Object.keys(copy).length > 20) return;
  const groups: StudioContent["groups"] = [];
  for (const group of s.groups) {
    if (
      !group ||
      !plain(group.title, 48) ||
      !group.title.trim() ||
      !Array.isArray(group.ids) ||
      group.ids.length > 20
    )
      return;
    groups.push({
      title: group.title,
      ids: [...new Set(group.ids.filter(allowed))],
    });
  }
  const productSeo: Record<string, ProductSeo> = {};
  if (s.productSeo !== undefined) {
    if (
      !s.productSeo ||
      typeof s.productSeo !== "object" ||
      Array.isArray(s.productSeo)
    )
      return;
    for (const id of Object.keys(s.productSeo).sort()) {
      if (!allowed(id)) continue;
      const pair = readProductSeo(s.productSeo[id]);
      if (!pair) return;
      if (pair.title.trim() || pair.description.trim()) productSeo[id] = pair;
    }
    if (Object.keys(productSeo).length > 20) return;
  }
  return {
    ...c,
    groups,
    copy,
    ...(Object.keys(productSeo).length ? { productSeo } : {}),
  };
}
export function move(order: Block[], from: Block, to: Block): Block[] {
  if (!order.includes(from) || !order.includes(to) || from === to) return order;
  const changed = order.filter((b) => b !== from);
  changed.splice(order.indexOf(to), 0, from);
  return changed;
}
export function assetUrl(id: string, handle?: string) {
  if (!validId(id) || (handle !== undefined && !validId(handle))) return "";
  return handle
    ? "/s/" + handle + "/media/" + id + ".webp"
    : "/api/studio-media/" + id + ".webp";
}
export const mediaName = (text: string) =>
  text.endsWith(".webp") && validId(text.slice(0, -5))
    ? text.slice(0, -5)
    : null;
