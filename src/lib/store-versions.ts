import { readDraft, type Draft, type StoreProduct } from "./store-builder.ts";
import { readHostedStore } from "./hosted-store.ts";
import { projectPromo } from "./studio-content.ts";
import { themes } from "./store-design.ts";
import { plain } from "./studio-content.ts";
export type Version = Pick<
  Draft,
  "name" | "theme" | "headline" | "design" | "studio"
> & { revision: number; at: string; label: string };
export type Library = {
  current: Version;
  past: Version[];
  base: Pick<Draft, "country" | "productIds" | "prices" | "email" | "returns">;
  items: Omit<StoreProduct, "goodsCents" | "handlingCents">[];
  scope: string;
  checked: string;
};
export type Change = {
  op: "name" | "unpin" | "restore";
  revision: number;
  target: number;
  previous: string;
  label: string;
  scope: string;
};
export function version(
  value: unknown,
  ids: string[],
  revision: number,
  at: string,
  label: string,
): Version {
  const raw = value as Partial<Draft>;
  const { name, headline, theme, design, studio } = readDraft({
    ...raw,
    productIds: ids,
  });
  if (
    !raw ||
    raw.theme !== theme ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    !Number.isFinite(Date.parse(at)) ||
    !plain(label, 48) ||
    !plain(name, 60) ||
    !plain(headline, 80) ||
    (raw.design && !design) ||
    (raw.studio && (!studio || !design))
  )
    throw Error("Invalid design version.");
  return { name, headline, theme, design, studio, revision, at, label };
}
export function validSelection(draft: Draft, items: Library["items"]) {
  const ids = draft.productIds;
  return (
    ids.length > 0 &&
    ids.length <= 20 &&
    new Set(ids).size === ids.length &&
    items.length === ids.length &&
    ids.every(
      (id, i) =>
        items[i]?.id === id &&
        items[i].minQty === 1 &&
        !!items[i].image &&
        Number.isSafeInteger(draft.prices[id]) &&
        draft.prices[id] > 0,
    )
  );
}
export function previewVersion(data: Library, v: Version) {
  const { base, items } = data;
  const draft = readDraft({
    ...base,
    name: v.name,
    headline: v.headline,
    theme: v.theme,
    design: v.design,
    studio: v.studio,
  });
  if (!validSelection(draft, items)) return;
  const s = draft.studio;
  const store = readHostedStore({
    ...draft,
    email: draft.email || "preview@example.invalid",
    returns: draft.returns || "Returns information pending.",
    checkoutEnabled: false,
    studio: s ? { ...s, promo: projectPromo(s.promo, items) } : undefined,
    products: items.map((p, i) => ({
      index: i + 1,
      title: p.title,seo:s?.productSeo?.[p.id],
      category: p.category,
      image: p.image,
      available: true,
      priceCents: base.prices[p.id],
      description: s?.copy[p.id] || p.description,
      collections:
        s?.groups.filter((g) => g.ids.includes(p.id)).map((g) => g.title) || [],
    })),
  });
  if (
    !store ||
    store.products.some((p) => !p.image) ||
    store.checkoutEnabled !== false ||
    (v.design && !store.design)
  )
    return;
  return {
    ...store,
    email: draft.email,
    returns: draft.returns,
    design: v.design,
  };
}
export function title(v: Version) {
  return (
    themes.find((t) => t.id === v.design?.preset)?.name ??
    "Classic " + v.theme[0].toUpperCase() + v.theme.slice(1)
  );
}
export function changes(a: Version, b: Version) {
  const A = a.studio,
    B = b.studio;
  const fields: [string, unknown, unknown][] = [
    ["Store name", a.name, b.name],
    ["Headline", a.headline, b.headline],
    ["Theme and styling", [a.theme, a.design], [b.theme, b.design]],
    ["Logo", A?.logo || "", B?.logo || ""],
    ["Banner", [A?.banner || "", A?.promo], [B?.banner || "", B?.promo]],
    ["Section order", A?.order, B?.order],
    ["Brand story", A?.story || "", B?.story || ""],
    ["Pages and navigation", A?.pages || [], B?.pages || []],
    ["Product descriptions", A?.copy || {}, B?.copy || {}],
    ["Product SEO",A?.productSeo??{},B?.productSeo??{}],
    ["Collections", A?.groups || [], B?.groups || []],
    [
      "Search settings",
      [A?.seoTitle, A?.summary, A?.searchable],
      [B?.seoTitle, B?.summary, B?.searchable],
    ],
  ];
  return fields
    .filter(([, x, y]) => JSON.stringify(x) !== JSON.stringify(y))
    .map(([k]) => k);
}
export function allowed(data: Library, request: Change) {
  if (
    !request ||
    request.revision !== data.current.revision ||
    request.scope !== data.scope ||
    !plain(request.label, 48) ||
    !plain(request.previous, 48)
  )
    return false;
  const v = [data.current, ...data.past].find(
    (x) => x.revision === request.target,
  );
  if (!v || v.label !== request.previous) return false;
  if (request.op === "name")
    return !!request.label.trim() && request.label.trim() !== v.label;
  if (request.op === "unpin") return !!v.label;
  return (
    request.op === "restore" &&
    v.revision < data.current.revision &&
    !!changes(data.current, v).length &&
    !!previewVersion(data, v)
  );
}
