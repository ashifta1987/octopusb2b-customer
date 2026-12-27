import { readDesign, themes, type Design } from "./store-design.ts";

export type Look = { design: Design; headline: string };
export const fields = {
  preset: "Layout & artwork",
  paper: "Background",
  accent: "Accent",
  font: "Headings",
  frame: "Corners",
  columns: "Grid columns",
  showHero: "Hero",
  showDetails: "Product summaries",
  showCategories: "Categories",
  headline: "Headline",
} as const;
export type Field = keyof typeof fields;
const keys = Object.keys(fields) as Field[];
export const scopes = {
  "Visual style": ["preset", "paper", "accent", "font", "frame", "columns"],
  "Colours only": ["paper", "accent"],
  "Typography only": ["font"],
  "Layout only": ["preset", "frame", "columns"],
  "Style and headline": [
    "preset",
    "paper",
    "accent",
    "font",
    "frame",
    "columns",
    "headline",
  ],
} satisfies Record<string, Field[]>;
export type Scope = keyof typeof scopes;
export function compose(
  base: Look,
  suggested: Look,
  selected: readonly Field[],
): Look {
  const design = { ...base.design };
  for (const key of keys)
    if (key !== "headline" && selected.includes(key))
      Object.assign(design, { [key]: suggested.design[key] });
  const headline = selected.includes("headline")
    ? suggested.headline
    : base.headline;
  const clean = readDesign(design);
  if (
    !clean ||
    typeof headline !== "string" ||
    headline.length > 80 ||
    /[<>\x00-\x1f\x7f]/.test(headline)
  )
    throw Error("Invalid design");
  return { design: clean, headline };
}
export function changes(base: Look, next: Look) {
  const value = (x: Look, k: Field) =>
    k === "headline" ? x.headline : x.design[k];
  return keys.filter((k) => value(base, k) !== value(next, k));
}
export function describe(x: Look, k: Field) {
  if (k === "headline") return x.headline || "Empty";
  if (k === "preset")
    return (
      themes.find((t) => t.id === x.design.preset)?.name ?? x.design.preset
    );
  const v = x.design[k];
  return typeof v === "boolean" ? (v ? "Shown" : "Hidden") : String(v);
}
// The only context sent alongside the merchant brief is the current visual style.
// Do not pass the draft, product data, merchant copy or account fields here.
export function designBrief(d: Design, scope: Scope, request: string) {
  const context = [
    "Current",
    d.preset,
    d.paper,
    d.accent,
    d.font,
    d.frame,
    d.columns,
    "columns.",
    scope + ".",
  ].join(" ");
  const line = request.trim().replace(/\s+/g, " ");
  if (
    line.length < 3 ||
    context.length + 1 + line.length > 320 ||
    /[<>\x00-\x1f\x7f]/.test(line)
  )
    throw Error("Invalid brief");
  return context + " " + line;
}
const colours = new Map(
  Object.entries({
    navy: "#102a43",
    teal: "#006d70",
    cream: "#fff7e6",
    ivory: "#fffaf0",
    white: "#ffffff",
    black: "#000000",
    blue: "#184ba8",
    green: "#245c42",
    red: "#aa2531",
    gold: "#b38a38",
    sage: "#cadac2",
    sand: "#f0e3d1",
    coral: "#eb765b",
  }),
);
const counts = new Map([
  ["two", 2],
  ["three", 3],
  ["four", 4],
]);
// Match entire instructions or decline the whole request. Never partially run a mixed prompt.
export function exactDesign(base: Look, request: string): Look | undefined {
  const d = { ...base.design };
  const parts = request
    .toLowerCase()
    .trim()
    .replace(/[ \t]+/g, " ")
    .replace(/[.!]$/, "")
    .split(/\s*(?:,\s*(?:and\s+)?|;|\band\b|\n)\s*/);
  if (!parts.length || parts.length > 12) return;
  for (const part of parts) {
    const phrase = part
      .trim()
      .replace(
        /^(please )?(?:(?:use|set|make|switch to|change) )?(?:(?:the|a|an) )?/,
        "",
      );
    const colour =
      /^(background|accent)(?: colou?r)? (?:to )?(#[\da-f]{6}|[a-z]+)$/.exec(
        phrase,
      );
    const reverse =
      /^(#[\da-f]{6}|[a-z]+) (background|accent)(?: colou?r)?$/.exec(phrase);
    const font =
      /^(serif|sans|sans-serif|mono|display)(?: headings| font)?$/.exec(phrase);
    const frame = /^(rounded|square|pill)(?: corners| buttons)?$/.exec(phrase);
    const count = /^(two|three|four|[234]) (?:grid )?columns$/.exec(phrase);
    const show =
      /^(show|hide) (?:the )?(hero|categories|product summaries|summaries)$/.exec(
        phrase,
      );
    if (colour || reverse) {
      const key = colour ? colour[1] : reverse![2];
      const token = colour ? colour[2] : reverse![1];
      const hex = token.startsWith("#") ? token : colours.get(token);
      if (!hex) return;
      d[key === "accent" ? "accent" : "paper"] = hex;
    } else if (font)
      d.font = (font[1] === "sans-serif" ? "sans" : font[1]) as Design["font"];
    else if (frame) d.frame = frame[1] as Design["frame"];
    else if (count)
      d.columns = (counts.get(count[1]) ??
        Number(count[1])) as Design["columns"];
    else if (show)
      d[
        show[2] === "hero"
          ? "showHero"
          : show[2] === "categories"
            ? "showCategories"
            : "showDetails"
      ] = show[1] === "show";
    else return;
  }
  if (
    !readDesign(d) ||
    base.headline.length > 80 ||
    /[<>\x00-\x1f\x7f]/.test(base.headline)
  )
    return;
  return { design: d, headline: base.headline };
}
