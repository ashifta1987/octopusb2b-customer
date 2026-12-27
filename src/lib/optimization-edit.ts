import { readDraft, type Draft } from "./store-builder.ts";
import { plain, validId, move, freshContent } from "./studio-content.ts";
import { photoAllowed } from "./store-marketing.ts";
import { ideasForSearch, snippet } from "./store-seo.ts";
import {
  isSeason,
  readPosts,
  type Post,
  type Season,
} from "./promotion-calendar.ts";
import { experiments } from "./store-optimization.ts";

export type Tactic = keyof typeof experiments;
export type Target = {
  scope: string;
  revision: number;
  title: string;
  tactic: Tactic;
  season: Season;
};
export type Item = {
  id: string;
  title: string;
  description: string;
  image: string;
  category: string;
  priceCents: number;
};
export type Snapshot = {
  target: Target;
  draft: Draft;
  item: Item;
  version: number;
  posts: Post[];
};
export type Edit = { slot: number; text: string };
export type Approval = {
  approved: true;
  target: Target;
  item: Item;
  version: number;
  edit: Edit;
  before: string;
};
export function validTarget(t: Target) {
  return (
    !!t &&
    plain(t.scope, 100) &&
    !!t.scope &&
    Number.isSafeInteger(t.revision) &&
    t.revision > 0 &&
    plain(t.title, 255) &&
    !!t.title.trim() &&
    typeof t.tactic === "string" &&
    Object.hasOwn(experiments, t.tactic) &&
    isSeason(t.season)
  );
}
export function publishedMatch(
  published: unknown,
  title: string,
  items: Item[],
) {
  const rows = (published as { products?: Item[] })?.products;
  if (!Array.isArray(rows)) return;
  const matches = rows.filter((p) => p?.title === title);
  if (matches.length !== 1) return;
  const item = items.find((i) => i.id === matches[0].id);
  if (
    item &&
    validId(item.id) &&
    item.title === title &&
    item.image === matches[0].image &&
    photoAllowed(item.image) &&
    Number.isSafeInteger(item.priceCents) &&
    item.priceCents > 0
  )
    return item;
}
export const limits = {
  intro: 240,
  order: 0,
  use: 800,
  scan: 800,
  search: 160,
  social: 220,
};
const firstSentence = (s: string) => s.trim().split(/(?<=[.?!])\s+/u)[0] || "";
export function previous(s: Snapshot, slot: number) {
  const {
    draft: d,
    item: p,
    target: { tactic: k },
  } = s;
  if (k === "social") return s.posts[slot]?.caption ?? "";
  if (k === "order") return (d.studio ?? freshContent()).order.join(" → ");
  if (k === "intro") return d.design?.intro ?? "";
  if (k === "search")
    return snippet(d.name, d.headline, d.studio, {
      ...p,
      description: d.studio?.copy[p.id] || p.description,
      seo: d.studio?.productSeo?.[p.id],
    }).description;
  return d.studio?.copy[p.id] || p.description;
}
export function initialText(s: Snapshot, slot: number) {
  const {
    target: { tactic: k },
    item: p,
    draft: d,
  } = s;
  const current = previous(s, slot);
  const sink =
    /dishwash|dish soap/i.test(p.title) &&
    /sponge/i.test(p.description) &&
    /tray/i.test(p.description) &&
    /scrubber/i.test(p.description);
  if (k === "order") return "";
  if (k === "intro") {
    const sentence = firstSentence(current);
    return sentence && sentence !== current
      ? sentence
      : sink && d.productIds.length === 1
        ? "Keep dish soap and a scrubber together at the sink."
        : "Browse " +
          (d.name || "the collection") +
          " for product photos and details.";
  }
  if (k === "search") return ideasForSearch(p, d.name).description;
  if (k === "social")
    return sink
      ? "Press a sponge on the tray for dish soap. Where do you keep your scrubber between washes?"
      : "What do you look for first when choosing an everyday essential? Take a closer look at the details.";
  if (sink)
    return k === "use"
      ? "Dispense dish soap by pressing a sponge on the top tray. Keep a scrubber in the separate side compartment."
      : "Press the top tray with a sponge. It dispenses dish soap. The side compartment holds a scrubber.";
  const lead = firstSentence(p.description);
  if (k === "use" && lead && !current.startsWith(lead))
    return (lead + " " + current).trim();
  return current.replace(
    /[,;] (?:and )?([a-z])/,
    (_, c: string) => ". " + c.toUpperCase(),
  );
}
export function propose(s: Snapshot, e: Edit) {
  const { target: t, draft: d, item, posts } = s;
  if (
    !validTarget(t) ||
    item.title !== t.title ||
    !validId(item.id) ||
    !photoAllowed(item.image) ||
    !d.productIds.includes(item.id) ||
    d.prices[item.id] !== item.priceCents ||
    !e ||
    !Number.isInteger(e.slot)
  )
    return;
  const k = t.tactic;
  if (k !== "social" && e.slot !== 0) return;
  if (!plain(e.text, limits[k])) return;
  const text = e.text.trim(),
    before = previous(s, e.slot);
  if (
    k !== "order" &&
    (!text ||
      text === before.trim() ||
      /https?:|www\.|[$£€¥@]|\b(?:usd|gbp|eur|checkout|buy now|payment|wholesale|supplier|discount|free shipping|guaranteed|order now|pay now)\b/i.test(
        text,
      ))
  )
    return;
  if (k === "social") {
    if (!s.version || !posts[e.slot] || posts[e.slot].channel === "homepage")
      return;
    const next = readPosts(
      posts.map((p, i) => (i === e.slot ? { ...p, caption: text } : p)),
    );
    if (!next) return;
    return { before, after: text, draft: d, posts: next };
  }
  if (!d.design) return;
  const studio = d.studio ?? freshContent();
  const next = { ...d };
  let after = text;
  if (k === "intro") next.design = { ...d.design, intro: text };
  else if (k === "order") {
    const pos = studio.order.indexOf("products");
    if (pos <= 0) return;
    const order = move(studio.order, "products", studio.order[pos - 1]);
    after = order.join(" → ");
    next.studio = { ...studio, order };
  } else if (k === "search") {
    const seo = studio.productSeo ?? {};
    next.studio = {
      ...studio,
      productSeo: {
        ...seo,
        [item.id]: { title: seo[item.id]?.title ?? "", description: text },
      },
    };
  } else next.studio = { ...studio, copy: { ...studio.copy, [item.id]: text } };
  const checked = readDraft(next);
  if (
    !checked.design ||
    (next.studio && !checked.studio) ||
    previous({ ...s, draft: checked }, 0) !== after
  )
    return;
  return { before, after, draft: next, posts };
}
export function approvedChange(s: Snapshot, a: Approval) {
  if (a?.approved !== true || s.version !== a.version || !a.item || !a.target)
    return;
  if (
    (Object.keys(s.item) as (keyof Item)[]).some(
      (k) => s.item[k] !== a.item[k],
    ) ||
    (Object.keys(s.target) as (keyof Target)[]).some(
      (k) => s.target[k] !== a.target[k],
    )
  )
    return;
  const r = propose(s, a.edit);
  return r && r.before === a.before ? r : undefined;
}
