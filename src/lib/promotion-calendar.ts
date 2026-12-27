import { readCampaign, type Campaign } from "./store-campaign.ts";
import { ideas, type Format } from "./store-marketing.ts";
export const seasons = [
  "New Year",
  "Spring refresh",
  "Ramadan",
  "Eid",
  "Summer",
  "Back to school",
  "Autumn",
  "Diwali",
  "Winter",
  "Christmas",
  "Year end",
  "Everyday",
] as const;
export type Season = (typeof seasons)[number];
export const channels = {
  homepage: { name: "Homepage", format: "banner" },
  instagram: { name: "Instagram post", format: "portrait" },
  facebook: { name: "Facebook post", format: "square" },
  story: { name: "Instagram story", format: "story" },
} as const satisfies Record<string, { name: string; format: Format }>;
export type Channel = keyof typeof channels;
export type Post = Campaign & { date: string; channel: Channel };
export const sequence = Object.keys(channels) as Channel[];
export function isSeason(value: unknown): value is Season {
  return seasons.some((s) => s === value);
}
export function day(value: string, offset = 0) {
  if (typeof value !== "string" || !/^20\d\d-\d\d-\d\d$/.test(value)) return "";
  const d = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value)
    return "";
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
export function formatDay(date: string) {
  return day(date)
    ? new Intl.DateTimeFormat("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }).format(new Date(date + "T00:00Z"))
    : "Choose date";
}
export function readPosts(raw: unknown): Post[] | undefined {
  if (!Array.isArray(raw) || raw.length !== 4) return;
  const rows: Post[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") return;
    const { date, channel, ...rest } = entry;
    const copy = readCampaign(rest);
    if (
      !copy ||
      !day(date) ||
      typeof channel !== "string" ||
      !Object.hasOwn(channels, channel) ||
      date <= (rows.at(-1)?.date ?? "")
    )
      return;
    rows.push({ date, channel: channel as Channel, ...copy });
  }
  return rows;
}
export function schedule(start: string, days: number, copy: unknown) {
  if (
    !day(start) ||
    ![7, 14, 28].includes(days) ||
    !Array.isArray(copy) ||
    copy.length !== 4
  )
    return;
  return readPosts(
    sequence.map((channel, i) => {
      const c = readCampaign(copy[i]);
      return c
        ? { ...c, channel, date: day(start, Math.round(((days - 1) * i) / 3)) }
        : null;
    }),
  );
}
const openings: Record<Season, string> = {
  "New Year": "A fresh start for everyday routines",
  "Spring refresh": "A lighter touch for spring",
  Ramadan: "Quiet moments this Ramadan",
  Eid: "A thoughtful detail for Eid",
  Summer: "A little more sunshine",
  "Back to school": "Back into a daily rhythm",
  Autumn: "A change of pace for autumn",
  Diwali: "Small moments of light",
  Winter: "A quieter winter routine",
  Christmas: "A detail for the festive season",
  "Year end": "A closer look before the year turns",
  Everyday: "An everyday favourite",
};
export function starterSeries(
  season: Season,
  item: { title: string; category: string },
): Campaign[] {
  const kitchen = /dishwash|dish soap|sink organiser/i.test(item.title);
  const focus = ideas(item).headline;
  const first = openings[season];
  const topic = kitchen ? "the dish soap dispenser" : "this selection";
  return [
    {
      heading: first,
      label: season,
      caption: first + ". Take a closer look at " + topic + ".",
      style: "editorial",
      motif: "arch",
    },
    {
      heading: focus,
      label: season + " edit",
      caption: kitchen
        ? "A sponge, a little soap and a clear spot by the tap. How do you set up your sink?"
        : "A detail worth a second look. Where would this fit into your day?",
      style: "spotlight",
      motif: "halo",
    },
    {
      heading: kitchen
        ? "A place for the washing up"
        : "Part of your daily routine",
      label: "In conversation",
      caption: kitchen
        ? "What do you like to keep within reach while washing up? Explore the dish soap dispenser in our " +
          season +
          " edit."
        : "Which everyday detail matters most to you? Explore our " +
          season +
          " selection.",
      style: "ribbon",
      motif: "rays",
    },
    {
      heading: kitchen ? "What belongs by your sink?" : "What caught your eye?",
      label: season,
      caption: kitchen
        ? "Take a closer look at the dish soap dispenser."
        : "Explore the featured item in our " + season + " edit.",
      style: "editorial",
      motif: "halo",
    },
  ];
}
function csvField(value: string) {
  const clean = value.replace(/[\r\n\t]/g, " ");
  return (
    '"' +
    (/^\s*[=+@-]/.test(clean) ? "'" : "") +
    clean.replaceAll('"', '""') +
    '"'
  );
}
const esc = (text: string) =>
  text
    .replaceAll("\\", "\\\\")
    .replace(/\r\n?|\n/g, "\\n")
    .replace(/[,;]/g, (s) => "\\" + s);
function fold(line: string) {
  let result = "",
    bytes = 0;
  const encoder = new TextEncoder();
  for (const c of line) {
    const n = encoder.encode(c).length;
    if (bytes + n > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += c;
    bytes += n;
  }
  return result;
}
export function exportPlan(
  posts: Post[],
  season: Season,
  title: string,
  kind: "csv" | "ics",
  now = new Date(),
) {
  const valid = readPosts(posts);
  if (!valid || !isSeason(season)) throw Error("Review the calendar first.");
  if (kind === "csv")
    return (
      [
        [
          "Date",
          "Campaign",
          "Channel",
          "Product",
          "Heading",
          "Label",
          "Caption",
          "Layout",
          "Motif",
        ],
        ...valid.map((p) => [
          p.date,
          season,
          channels[p.channel].name,
          title,
          p.heading,
          p.label,
          p.caption,
          p.style,
          p.motif,
        ]),
      ]
        .map((row) => row.map(csvField).join(","))
        .join("\r\n") + "\r\n"
    );
  const stamp = now.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//OctopusB2B//Campaign planner//EN",
    "CALSCALE:GREGORIAN",
  ];
  for (const p of valid)
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + crypto.randomUUID() + "@octopusb2b.com",
      "DTSTAMP:" + stamp,
      "DTSTART;VALUE=DATE:" + p.date.replaceAll("-", ""),
      "DTEND;VALUE=DATE:" + day(p.date, 1).replaceAll("-", ""),
      "SUMMARY:" + esc(channels[p.channel].name + " · " + p.heading),
      "DESCRIPTION:" + esc(season + " · " + title + "\n" + p.caption),
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  return [...lines, "END:VCALENDAR", ""].map(fold).join("\r\n");
}
