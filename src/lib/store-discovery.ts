import type { HostedItem } from "./hosted-store.ts";
export type Filters = {
  query: string;
  category: string;
  collection: string;
  sort: "featured" | "price-up" | "price-down" | "title";
};
export const initialFilters: Filters = {
  query: "",
  category: "",
  collection: "",
  sort: "featured",
};
const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Mark}/gu, "")
    .toLowerCase();
export function browse(
  products: readonly HostedItem[],
  filters: Filters,
  showCategories = true,
) {
  const words = normalize(filters.query.trim().slice(0, 100))
    .split(/\s+/)
    .filter(Boolean);
  const result = products.filter((p) => {
    if (!p.available) return false;
    if (filters.category && showCategories && p.category !== filters.category)
      return false;
    if (filters.collection && !p.collections?.includes(filters.collection))
      return false;
    if (!words.length) return true;
    const text = normalize(
      [
        p.title,
        p.description,
        showCategories ? p.category : "",
        ...(p.collections ?? []),
      ].join(" "),
    );
    return words.every((w) => text.includes(w));
  });
  switch (filters.sort) {
    case "price-up":
      return result.sort((a, b) => a.priceCents - b.priceCents);
    case "price-down":
      return result.sort((a, b) => b.priceCents - a.priceCents);
    case "title":
      return result.sort((a, b) =>
        a.title.localeCompare(b.title, "en", {
          sensitivity: "base",
          numeric: true,
        }),
      );
    default:
      return result;
  }
}
