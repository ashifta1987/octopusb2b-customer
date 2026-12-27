import { validHandle } from "./hosted-store.ts";
export const sources = {
  direct: "Direct or unknown",
  search: "Search",
  social: "Social",
  referral: "Referral",
} as const;
export type Source = keyof typeof sources;
export function sourceFor(referrer: string, origin: string, handle: string) {
  if (!validHandle(handle)) return "direct";
  try {
    const r = new URL(referrer);
    if (!/^https?:$/.test(r.protocol)) return "direct";
    if (
      r.origin === origin &&
      r.pathname.split("/")[1] === "s" &&
      r.pathname.split("/")[2]?.toLowerCase() === handle.toLowerCase()
    )
      return "internal";
    if (
      /(^|\.)(google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})|bing\.com|duckduckgo\.com|search\.yahoo\.com|ecosia\.org|baidu\.com|yandex\.(ru|com))$/i.test(
        r.hostname,
      )
    )
      return "search";
    if (
      /(^|\.)(instagram\.com|facebook\.com|fb\.com|pinterest\.com|x\.com|twitter\.com|t\.co|tiktok\.com|linkedin\.com|youtube\.com|reddit\.com|whatsapp\.com|threads\.net)$/i.test(
        r.hostname,
      )
    )
      return "social";
    return "referral";
  } catch {
    return "direct";
  }
}
export type Daily = {
  day: string;
  visits: number;
  views: number;
  details: number;
  engaged: number;
};
export type Stats = {
  status: "ready";
  days: number;
  end: string;
  series: Daily[];
  sources: Record<Source, number>;
  products: { title: string; views: number; engaged: number }[];
};
const count = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const date = (s: unknown): s is string =>
  typeof s === "string" &&
  /^20\d\d-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().startsWith(s);
export function readStats(value: unknown, span: number): Stats | undefined {
  const r = value as Stats;
  if (
    !r ||
    r.status !== "ready" ||
    ![7, 30, 90].includes(span) ||
    r.days !== span ||
    !date(r.end) ||
    !Array.isArray(r.series) ||
    r.series.length > span ||
    !r.sources ||
    typeof r.sources !== "object" ||
    Array.isArray(r.sources) ||
    !Array.isArray(r.products) ||
    r.products.length > 20
  )
    return;
  const series = Array.from({ length: span }, (_, i) => ({
    day: new Date(Date.parse(r.end) + (i - span + 1) * 86400000)
      .toISOString()
      .slice(0, 10),
    visits: 0,
    views: 0,
    engaged: 0,
    details: 0,
  }));
  const seen = new Set();
  for (const x of r.series) {
    if (
      !x ||
      !date(x.day) ||
      seen.has(x.day) ||
      ![x.views, x.visits, x.details, x.engaged].every(count) ||
      Math.max(x.details, x.visits, x.engaged) > x.views
    )
      return;
    const slot = series.find((y) => y.day === x.day);
    if (!slot) return;
    seen.add(x.day);
    Object.assign(slot, {
      visits: x.visits,
      views: x.views,
      engaged: x.engaged,
      details: x.details,
    });
  }
  const channels = { direct: 0, social: 0, search: 0, referral: 0 };
  for (const [key, n] of Object.entries(r.sources)) {
    if (!Object.hasOwn(channels, key) || !count(n)) return;
    channels[key as Source] = n;
  }
  const products = [];
  for (const item of r.products) {
    if (
      !item ||
      typeof item.title !== "string" ||
      item.title.length > 255 ||
      !count(item.views) ||
      !count(item.engaged) ||
      item.engaged > item.views
    )
      return;
    products.push({
      title: item.title,
      views: item.views,
      engaged: item.engaged,
    });
  }
  const all = summarize(series);
  if (
    all.visits !== Object.values(channels).reduce((a, n) => a + n, 0) ||
    all.details !== products.reduce((a, x) => a + x.views, 0)
  )
    return;
  return {
    status: "ready",
    days: span,
    end: r.end,
    sources: channels,
    products,
    series,
  };
}
export function summarize(series: Daily[]) {
  const result = { visits: 0, views: 0, details: 0, engaged: 0 };
  for (const row of series)
    for (const k of Object.keys(result) as (keyof typeof result)[])
      result[k] += row[k];
  return result;
}
export function tip(s: Stats) {
  const { views, details, engaged } = summarize(s.series);
  if (!views)
    return "Share your published store address to start measuring visits. Private previews do not count.";
  if (views < 10)
    return "The sample is small. Compare several days before changing the design.";
  if (!details)
    return "No product views yet. Check whether the featured product is easy to open on a phone.";
  if (engaged * 2 < views)
    return "Try a clearer opening headline. Compare engagement over the next week.";
  return "Compare the most viewed product with the homepage feature before your next campaign.";
}
export function canMeasure(flags: {
  visible: boolean;
  prefetch: boolean;
  gpc?: boolean;
  dnt: string | null;
  bot: boolean;
}) {
  return (
    flags.visible &&
    !flags.prefetch &&
    !flags.gpc &&
    flags.dnt !== "1" &&
    !flags.bot
  );
}
