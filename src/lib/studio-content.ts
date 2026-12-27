import { readPages, type StorePage } from "./store-pages.ts";
export const blocks = [
  "hero",
  "banner",
  "story",
  "collections",
  "products",
] as const;
export type Block = (typeof blocks)[number];
export type Content = {
  pages?: StorePage[];
  order: Block[];
  logo: string;
  banner: string;
  story: string;
  seoTitle: string;
  summary: string;
  searchable: boolean;
};
export type StudioContent = Content & {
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
export function readContent(x: unknown): Content | undefined {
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
  return {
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
  const c = readContent(x);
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
  return { ...c, groups, copy };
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
