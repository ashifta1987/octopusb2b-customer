import {
  type HostedStore,
  type HostedItem,
  validHandle,
} from "./hosted-store.ts";
import { readProductSeo, type ProductSeo } from "./studio-content.ts";
import { isSlug } from "./store-pages.ts";
import { appOrigin } from "./hosts.ts";

type Listing = Pick<HostedItem, "title" | "description" | "category" | "seo">;
export function cleanSnippet(text: string, limit: number) {
  const clean = text.replace(/\s+/g, " ").trim();
  return Array.from(clean).slice(0, limit).join("");
}
export function snippet(
  name: string,
  headline: string,
  home: { seoTitle: string; summary: string } | undefined,
  listing?: Listing,
) {
  const title = listing
    ? listing.seo?.title.trim() || listing.title + " · " + name
    : home?.seoTitle.trim() || name;
  const description = cleanSnippet(
    listing?.seo?.description.trim() ||
      listing?.description.trim() ||
      home?.summary.trim() ||
      headline ||
      name,
    160,
  );
  return { title, description };
}
export function ideasForSearch(p: Listing, name: string) {
  const sink =
    /dishwash|dish soap|washing.up liquid/i.test(p.title) &&
    /storage box|dispenser/i.test(p.title);
  const words = cleanSnippet(p.title, 150)
    .replace(/[^\p{L}\p{N} -]/gu, " ")
    .split(/\s+/)
    .filter(
      (s) =>
        s.length > 1 && !/^(the|for|with|and|from|cross|border|type)$/i.test(s),
    );
  const category = cleanSnippet(p.category, 44);
  const keywords = (
    sink
      ? [
          "dish soap dispenser",
          "washing up liquid dispenser",
          "kitchen sink organiser",
        ]
      : [words.slice(0, 3).join(" "), category, words.slice(-3).join(" ")]
  )
    .map((s) => cleanSnippet(s, 44))
    .filter(Boolean);
  const short = sink ? "Dish soap dispenser" : cleanSnippet(p.title, 60);
  const title = cleanSnippet(short + " · " + name, 65);
  const description = sink
    ? cleanSnippet(
        "Explore the press-type dish soap dispenser from " +
          name +
          ". See the product photo and details for your kitchen sink.",
        160,
      )
    : cleanSnippet(
        p.description || "Explore " + short + " at " + name + ".",
        160,
      );
  return { title, description, keywords: [...new Set(keywords)] };
}
export type Suggestion = ProductSeo & { keywords: string[] };
export function readSuggestion(input: unknown): Suggestion | undefined {
  const pair = readProductSeo(input);
  const keys = (input as Suggestion)?.keywords;
  if (
    !pair ||
    !Array.isArray(keys) ||
    keys.length !== 3 ||
    !keys.every((k) => typeof k === "string" && k.length <= 44)
  )
    return;
  if (
    [pair.title, pair.description, ...keys].some(
      (s) =>
        !s.trim() ||
        /[<>\x00-\x1f\x7f0-9%$£€¥@]|https?:|www\.|\b(?:supplier|wholesale|password|secret|octopus|sanford|USD|EUR|GBP|buy|purchase|orders?|checkout|stock|shipping|delivery|free|sale|discount|guaranteed|payment|pay|coupon|deal|best|cheapest)\b/i.test(
          s,
        ),
    )
  )
    return;
  if (new Set(keys.map((s) => s.toLowerCase().trim())).size !== 3) return;
  return { ...pair, keywords: keys };
}
export function storeRoot(handle: string) {
  if (!validHandle(handle)) throw Error("Invalid storefront");
  return appOrigin("customer") + "/s/" + handle.toLowerCase();
}
export function searchUrls(handle: string, shop: HostedStore) {
  if (!shop.studio?.searchable || shop.checkoutEnabled !== false) return [];
  const root = storeRoot(handle);
  const products = shop.products
    .filter(
      (p) =>
        p.available &&
        p.image &&
        p.priceCents > 0 &&
        Number.isInteger(p.index) &&
        p.index > 0 &&
        p.index <= 20,
    )
    .map((p) => root + "/p/" + p.index);
  if (!products.length) return [];
  const pages = shop.design
    ? (shop.studio.pages
        ?.filter((p) => p.enabled && isSlug(p.slug))
        .map((p) => root + "/pages/" + p.slug) ?? [])
    : [];
  return [root, ...products, ...pages];
}
export function xmlForStore(handle: string, shop: HostedStore) {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    searchUrls(handle, shop)
      .map((url) => "<url><loc>" + url + "</loc></url>")
      .join("\n") +
    "\n</urlset>\n"
  );
}
