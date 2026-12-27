import type { Design } from "./store-design.ts";
import { plain } from "./studio-content.ts";
export type Brand = Pick<Design, "accent" | "paper" | "font"> & {
  symbol: string;
  detail: string;
  highlight: string;
};
export type Kit = Brand & { name: string };
export type Entry = { slot: number; version: number; recipe: Kit };
export const fonts = {
  serif: "Georgia, serif",
  sans: "Arial, sans-serif",
  display: "Impact, 'Arial Black', sans-serif",
  mono: "'Courier New', monospace",
};
export const palettes = [
  { name: "Forest", paper: "#f6f4e9", accent: "#114b41", highlight: "#e2b750" },
  { name: "Marine", paper: "#edf6fc", accent: "#123668", highlight: "#45c9c3" },
  { name: "Plum", paper: "#fcf0f5", accent: "#662456", highlight: "#f4a082" },
  { name: "Clay", paper: "#fff7eb", accent: "#853722", highlight: "#f8b657" },
  {
    name: "Midnight",
    paper: "#141d31",
    accent: "#c5e3ff",
    highlight: "#4782cf",
  },
  { name: "Ink", paper: "#fafafa", accent: "#181b22", highlight: "#ff7456" },
] as const;
export const symbols = [
  {
    name: "Droplet",
    symbol:
      "M50 6 C44 18 18 43 18 61 C18 80 33 94 50 94 C67 94 82 80 82 61 C82 43 56 18 50 6 Z",
    detail: "M30 63 Q41 67 60 44 Q64 64 46 80 Q34 78 30 63 Z",
  },
  {
    name: "Bloom",
    symbol:
      "M50 29 C45 2 12 6 24 34 C2 19 0 64 25 54 C1 73 37 96 47 69 C45 99 86 91 70 66 C99 79 99 36 72 45 C94 20 55 3 50 29 Z",
    detail: "M50 35 C69 35 69 64 50 64 C31 64 31 35 50 35 Z",
  },
  {
    name: "Fold",
    symbol: "M8 72 L41 12 L61 12 L28 72 Z M41 88 L70 36 L92 75 L84 88 Z",
    detail: "M54 40 L69 13 L85 40 Z",
  },
  {
    name: "Orbit",
    symbol:
      "M50 8 C73 8 92 27 92 50 C92 73 73 92 50 92 C27 92 8 73 8 50 C8 27 27 8 50 8 Z",
    detail: "M22 59 Q57 57 64 20 Q74 57 35 76 Z M65 74 L77 52 L80 74 Z",
  },
];
export function starter(
  index: number,
  palette: number,
  font: Design["font"],
): Brand {
  const { symbol, detail } = symbols[index];
  const { accent, paper, highlight } = palettes[palette];
  return { symbol, detail, accent, paper, highlight, font };
}
function validPath(x: unknown): x is string {
  if (
    typeof x !== "string" ||
    x.length < 10 ||
    x.length > 700 ||
    !/^M[0-9MLQCZ,. ]+Z$/.test(x)
  )
    return false;
  const pieces = x.match(/[MLQCZ][^MLQCZ]*/g);
  if (!pieces || pieces.length > 44) return false;
  let open = false,
    draw = false;
  for (const part of pieces) {
    const op = part[0];
    if (op === "Z") {
      if (part.trim() !== "Z" || !open || !draw) return false;
      open = false;
      continue;
    }
    if (op === "M") {
      if (open) return false;
      open = true;
      draw = false;
    } else {
      if (!open) return false;
      draw = true;
    }
    const values = part.slice(1).trim().split(/[ ,]+/);
    const count = op === "C" ? 6 : op === "Q" ? 4 : 2;
    if (
      !values.length ||
      values.length % count ||
      values.some((v) => !/^\d{1,3}(\.\d{1,3})?$/.test(v) || Number(v) > 100)
    )
      return false;
  }
  return !open;
}
function light(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string) {
  const x = light(a),
    y = light(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export function readKit(value: unknown): Kit | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const k = value as Kit;
  if (
    !plain(k.name, 48) ||
    !k.name.trim() ||
    !validPath(k.symbol) ||
    !validPath(k.detail) ||
    k.symbol === k.detail ||
    ![k.paper, k.accent, k.highlight].every(
      (c) => typeof c === "string" && /^#[a-f0-9]{6}$/i.test(c),
    ) ||
    typeof k.font !== "string" ||
    !Object.hasOwn(fonts, k.font) ||
    Object.keys(k).length !== 7
  )
    return;
  const { name, symbol, detail, paper, accent, highlight, font } = k;
  return { name: name.trim(), symbol, detail, paper, accent, highlight, font };
}
export function usable(k: Brand) {
  return (
    contrast(k.paper, k.accent) >= 3 && contrast(k.accent, k.highlight) >= 1.5
  );
}
export function markSvg(brand: Brand) {
  const k = readKit({ ...brand, name: "Logo" });
  if (!k) throw Error("Invalid logo.");
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 100 100"><path fill="' +
    k.accent +
    '" d="' +
    k.symbol +
    '"/><path fill="' +
    k.highlight +
    '" d="' +
    k.detail +
    '"/></svg>'
  );
}
export function applyBrand(design: Design, kit: Brand): Design {
  return { ...design, accent: kit.accent, paper: kit.paper, font: kit.font };
}
