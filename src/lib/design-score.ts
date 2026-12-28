import { compose, designBrief, type Look } from "./design-proposal.ts";
import { contrast, ink, themes, type Design } from "./store-design.ts";

type Item = { category: string; description: string };
type Check = { label: string; points: number; ok: boolean; detail: string };

// Preserve the accent's hue as far as possible while meeting the contrast target.
function legibleAccent({ accent, paper }: Design) {
  const target = ink(paper) === "#000000" ? 0 : 255;
  for (let step = 1; step <= 100; step++) {
    const candidate = "#" + [1, 3, 5].map(i => {
      const channel = parseInt(accent.slice(i, i + 2), 16);
      return Math.round(channel + (target - channel) * step / 100).toString(16).padStart(2, "0");
    }).join("");
    if (contrast(candidate, paper) >= 4.5) return candidate;
  }
  return ink(paper);
}

export function designScore(look: Look, items: readonly Item[]) {
  if (!items.length) return null;
  const d = look.design;
  const ratio = contrast(d.paper, d.accent);
  const categories = new Set(items.map(p => p.category.trim().toLowerCase()).filter(Boolean));
  const summaries = items.filter(p => p.description.trim()).length;
  const rail = themes.find(t => t.id === d.preset)?.layout === "rail";
  const fit = rail || items.length === 1 || d.columns <= items.length;
  const message = (d.showHero ? look.headline : d.intro).trim();
  const checks: Check[] = [
    {
      label: "Colour contrast", points: 30, ok: ratio >= 4.5,
      detail: "Accent against background · " + (Math.floor(ratio * 100) / 100).toFixed(2) + " to 1. Target 4.5 or higher.",
    },
    {
      label: "Opening message", points: 20, ok: !!message,
      detail: message ? (d.showHero ? "Headline visible." : "Collection introduction visible.")
        : d.showHero ? "Add a headline in Customize to explain what you sell."
        : "Add an introduction in Customize or show the hero with a headline.",
    },
    {
      label: "Desktop grid", points: 20, ok: fit,
      detail: items.length === 1 || rail ? "Single-column layout."
        : fit ? "The first row is filled." : "Use fewer columns to fill the first row.",
    },
    {
      label: "Category navigation", points: 15, ok: categories.size < 2 || d.showCategories,
      detail: categories.size < 2 ? "No category filter needed."
        : d.showCategories ? "Shoppers can filter by category." : "Show categories to enable filtering.",
    },
    {
      label: "Product summaries", points: 15, ok: d.showDetails && summaries === items.length,
      detail: summaries < items.length ? "Add missing descriptions in Products."
        : d.showDetails ? "Cards include product descriptions." : "Show short excerpts on the product cards.",
    },
  ];
  const adjusted = { ...d };
  if (ratio < 4.5) adjusted.accent = legibleAccent(d);
  if (!fit) adjusted.columns = items.length === 2 ? 2 : 3;
  if (categories.size > 1) adjusted.showCategories = true;
  if (summaries === items.length) adjusted.showDetails = true;
  if (!message && !d.showHero && look.headline.trim()) adjusted.showHero = true;
  return {
    checks,
    score: checks.reduce((n, c) => n + (c.ok ? c.points : 0), 0),
    improved: { design: adjusted, headline: look.headline },
  };
}

// GPT sees visual settings only, alongside the name and market required by HQ.
export const accentBrief = (d: Design) => designBrief(d, "Colours only",
  `Keep paper exactly ${d.paper}. Replace accent ${d.accent} with a distinct ${ink(d.paper) === "#000000" ? "dark" : "light"} shade of similar hue. Target at least 4.5 to 1 contrast against ${d.paper}.`);

export function checkedAccent(base: Look, reply: Look) {
  const next = compose(base, reply, ["accent"]);
  if (contrast(next.design.paper, next.design.accent) < 4.5) return null;
  return next;
}
