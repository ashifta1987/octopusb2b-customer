import { summarize, type Stats } from "./store-traffic.ts";

export const areas = {
  homepage: "Homepage",
  product: "Product page",
  reach: "Marketing",
} as const;
export type Area = keyof typeof areas;
export const experiments = {
  order: {
    title: "Bring the product grid forward",
    tool: "Content → Homepage sections",
    change:
      "Move Products up one position. Keep the banner, text and product selection the same.",
    review:
      "In the phone preview, check how far you scroll before you can open a product.",
  },
  intro: {
    title: "Shorten the homepage introduction",
    tool: "Customize → Homepage",
    change:
      "Replace the introduction with one sentence explaining what the collection is for. Keep the headline and photo.",
    review:
      "Check that the first product is easy to find below the introduction on a phone.",
  },
  use: {
    title: "Lead with the product’s use",
    tool: "Products → Product descriptions",
    change:
      "Open the selected item and start its description with one verified use. Keep the remaining facts and photo unchanged.",
    review:
      "Read the first sentence beside the approved photo. Remove anything the product details cannot substantiate.",
  },
  scan: {
    title: "Make the description easier to scan",
    tool: "Products → Product descriptions",
    change:
      "Break the first long sentence into two short sentences. Keep the same facts, product image and price.",
    review:
      "Check the product page on mobile. Make sure the opening lines explain what the item does.",
  },
  social: {
    title: "Test a single campaign caption",
    tool: "Promote → Campaign planner",
    change:
      "Draft a caption around one everyday use of the featured item. Use the approved image and keep the audience and format consistent.",
    review:
      "Check the draft against the product description. If you share it later, use one social channel and the public catalogue link.",
  },
  search: {
    title: "Clarify a product search snippet",
    tool: "SEO",
    change:
      "Rewrite the product search description around one relevant search phrase. Leave the page title and image alone.",
    review:
      "Check the search preview for repetition or unsupported claims. Allow time for search engines to revisit the page.",
  },
} as const;
export type Choices = {
  first: Area;
  layout: "order" | "intro";
  description: "use" | "scan";
  channel: "social" | "search";
};
export type Plan = Choices & Record<Area, string>;
export function checkedPlan(value: unknown): Plan | undefined {
  if (!value || typeof value !== "object") return;
  const v = value as Plan;
  if (
    Object.keys(v).length !== 7 ||
    typeof v.first !== "string" ||
    !Object.hasOwn(areas, v.first) ||
    !["order", "intro"].includes(v.layout) ||
    !["scan", "use"].includes(v.description) ||
    !["social", "search"].includes(v.channel)
  )
    return;
  const lines = [v.homepage, v.product, v.reach];
  if (
    lines.some(
      (line) =>
        typeof line !== "string" ||
        line.trim().length < 8 ||
        line.length > 200 ||
        /[<>@\x00-\x1f0-9%$€£]|www\.|https?:|\b(?:checkout|payment|buy|sale|order|discount|shipping|conversion|profit|revenue|purchase)\b/i.test(
          line,
        ),
    )
  )
    return;
  return {
    first: v.first,
    layout: v.layout,
    description: v.description,
    channel: v.channel,
    homepage: v.homepage,
    product: v.product,
    reach: v.reach,
  };
}
export function matchesBaseline(stats: Stats, raw: unknown) {
  const r = raw as ReturnType<typeof summarize> & {
    days: number;
    sources: Stats["sources"];
  };
  const totals = summarize(stats.series);
  return (
    !!r &&
    stats.days === r.days &&
    !!r.sources &&
    (Object.keys(totals) as (keyof typeof totals)[]).every(
      (k) => r[k] === totals[k],
    ) &&
    (Object.keys(stats.sources) as (keyof Stats["sources"])[]).every(
      (k) => stats.sources[k] === (r.sources[k] ?? 0),
    )
  );
}
export function evidence(stats: Stats) {
  const sum = summarize(stats.series);
  const active = stats.series.filter((d) => d.views > 0).length;
  const sparse = sum.views < 10 || active < 3;
  const picks: Choices = {
    first:
      sparse || !sum.visits
        ? "reach"
        : sum.details * 4 < sum.views
          ? "homepage"
          : "product",
    layout: sum.details * 4 < sum.views ? "order" : "intro",
    description:
      sum.details &&
      stats.products.reduce((n, p) => n + p.engaged, 0) * 2 >= sum.details
        ? "scan"
        : "use",
    channel: stats.sources.search > stats.sources.social ? "search" : "social",
  };
  return { sum, active, sparse, picks };
}
const count = (x: number) => x.toLocaleString("en-GB");
const fraction = (n: number, all: number) =>
  all
    ? count(n) + " of " + count(all) + " (" + Math.round((100 * n) / all) + "%)"
    : "No views yet";
export function buildExperiment(
  stats: Stats,
  area: Area,
  index: number,
  plan?: Plan,
) {
  const item = stats.products[index];
  if (!item || !Number.isInteger(index) || index < 0) return;
  const { sum, sparse, picks } = evidence(stats);
  const settings = plan ?? picks;
  const key =
    area === "homepage"
      ? settings.layout
      : area === "product"
        ? settings.description
        : settings.channel;
  const action = experiments[key];
  const metric =
    area === "homepage"
      ? "Share of views on product pages"
      : area === "product"
        ? "Engaged views for this product"
        : key === "search"
          ? "Estimated search visits"
          : "Estimated social visits";
  const baseline =
    area === "homepage"
      ? fraction(sum.details, sum.views)
      : area === "product"
        ? fraction(item.engaged, item.views)
        : count(stats.sources[settings.channel]);
  const context =
    area === "reach"
      ? "Traffic sources cover the whole store. They cannot identify which post or link led to a visit."
      : area === "homepage"
        ? "This share includes direct product visits. Use it as a store-wide indicator."
        : "Engagement includes a control click or ten seconds of visible page time.";
  const measure =
    sparse || (area === "product" && item.views < 10)
      ? "Collect more activity before judging this change. Keep the same item and compare equal periods after a single change."
      : "Compare with another " +
        stats.days +
        "-day window after a single change. Keep the same selection and note other campaigns.";
  const notes = plan?.[area];
  const range = stats.series[0].day + " to " + stats.end + " UTC";
  const brief = [
    areas[area] + " · " + action.title,
    range,
    area === "homepage" ? "" : item.title,
    metric + " — " + baseline,
    context,
    notes
      ? "AI suggestion — " + notes
      : "Suggested test based on dashboard rules",
    "Website editor → " + action.tool,
    action.change,
    action.review,
    measure,
    "Planning only. No store changes or posts have been made.",
  ]
    .filter(Boolean)
    .join("\n\n");
  return { ...action, metric, baseline, context, measure, notes, range, brief };
}
// Compare equal groups of completed UTC days. Days before the first observed view
// may predate measurement, so never infer growth from an empty starting window.
export function compareTraffic(stats: Stats) {
  const size = stats.days === 7 ? 3 : stats.days === 30 ? 7 : 28;
  const complete = stats.series.slice(-2 * size - 1, -1);
  const before = complete.slice(0, size),
    after = complete.slice(size);
  const metric = (period: Stats["series"]) => {
    const t = summarize(period);
    return {
      range: period[0].day + " – " + period.at(-1)!.day,
      views: t.views,
      visits: t.visits,
      details: t.details,
      engagement: fraction(t.engaged, t.views),
    };
  };
  if (
    complete.length !== 2 * size ||
    !stats.series.some((d) => d.day <= complete[0].day && d.views > 0) ||
    [before, after].some(
      (part) =>
        summarize(part).views < 10 ||
        part.filter((d) => d.views > 0).length < 2,
    )
  )
    return { size };
  return { size, previous: metric(before), recent: metric(after) };
}
