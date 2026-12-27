import { plain, styles, type Promo } from "./studio-content.ts";
export const motifs = { halo: "Halo", arch: "Arch", rays: "Sunburst" } as const;
export type Motif = keyof typeof motifs;
export type Campaign = {
  heading: string;
  label: string;
  style: Promo["style"];
  motif: Motif;
  caption: string;
};
export type Selection = { owner: string; slot: number; version: number };
export function readCampaign(raw: unknown): Campaign | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const c = raw as Campaign;
  const valid = (text: string, n: number) =>
    plain(text, n) &&
    text.trim() &&
    !/[0-9%$£€¥@]|https?:|www\.|\b(?:supplier|wholesale|password|secret|octopus|sanford|USD|EUR|GBP|buy|purchase|orders?|checkout|stock|shipping|delivery|free|sale|off|discount|guaranteed|payment|pay|shop now|limited time|coupon|save now|deal)\b/i.test(
      text,
    );
  if (
    Object.keys(c).length !== 5 ||
    !valid(c.heading, 64) ||
    !valid(c.label, 30) ||
    !valid(c.caption, 220) ||
    !styles.includes(c.style) ||
    typeof c.motif !== "string" ||
    !Object.hasOwn(motifs, c.motif)
  )
    return;
  return {
    heading: c.heading.trim(),
    label: c.label.trim(),
    style: c.style,
    motif: c.motif,
    caption: c.caption.trim(),
  };
}
