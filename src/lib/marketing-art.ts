import { formats, photoAllowed, type Format } from "./store-marketing.ts";
import { styleVars, ink, type Design } from "./store-design.ts";
import { assetUrl, type Promo } from "./studio-content.ts";
import { money } from "./hosted-store.ts";
type Art = {
  format: Format;
  brand: string;
  logo: string;
  photo: string;
  category: string;
  price: number;
  market: string;
  includePrice: boolean;
  design: Design;
  promo: Promo;
};
type Ctx = CanvasRenderingContext2D;
export function linesFor(
  text: string,
  measure: (s: string) => number,
  width: number,
) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? line + " " + word : word;
    if (measure(next) <= width) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const letter of Array.from(word)) {
      if (line && measure(line + letter) > width) {
        lines.push(line);
        line = "";
      }
      line += letter;
    }
  }
  if (line) lines.push(line);
  return lines;
}
async function imageFor(url: string) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.referrerPolicy = "no-referrer";
  img.src = url;
  await img.decode();
  if (!img.naturalWidth || !img.naturalHeight) throw Error("Image unavailable");
  return img;
}
function fit(
  c: Ctx,
  image: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const f = Math.min(w / image.naturalWidth, h / image.naturalHeight);
  const a = image.naturalWidth * f,
    b = image.naturalHeight * f;
  c.drawImage(image, x + (w - a) / 2, y + (h - b) / 2, a, b);
}
function headline(
  c: Ctx,
  s: string,
  x: number,
  y: number,
  w: number,
  h: number,
  max: number,
  font: string,
) {
  let size = max,
    rows: string[] = [];
  while (size > 12) {
    c.font = font.replace("SIZE", size + "px");
    rows = linesFor(s, (v) => c.measureText(v).width, w);
    if (rows.length * size * 1.09 <= h) break;
    size -= 2;
  }
  const step = size * 1.09;
  rows.forEach((row, i) =>
    c.fillText(row, x, y + (h - rows.length * step) / 2 + i * step, w),
  );
}
function panel(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  colour: string,
) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = colour;
  c.fill();
}
export async function paintArt(canvas: HTMLCanvasElement, art: Art) {
  if (
    !photoAllowed(art.photo) ||
    !art.brand.trim() ||
    !art.promo.heading.trim()
  )
    throw Error("Missing artwork");
  const [photo, logo] = await Promise.all([
    imageFor(art.photo),
    art.logo ? imageFor(assetUrl(art.logo)) : null,
  ]);
  const { width: w, height: h } = formats[art.format];
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d");
  if (!c) throw Error("Canvas unavailable");
  const { design: d, promo } = art;
  const wide = art.format === "banner",
    tall = art.format === "story",
    editorial = promo.style === "editorial",
    ribbon = promo.style === "ribbon";
  const bg = editorial || ribbon ? d.paper : d.accent;
  const fg = ink(bg) === "#ffffff" ? "#ffffff" : "#10161c";
  const accent = editorial || ribbon ? d.accent : d.paper;
  const font = styleVars(d)["--headline"];
  const m = wide ? 78 : 68,
    top = tall ? 164 : wide ? 68 : 54;
  const size = wide ? 700 : tall ? 898 : 560;
  const px = wide ? (editorial ? 50 : w - size - 50) : (w - size) / 2;
  const py = wide ? 50 : tall ? 626 : 358;
  const tx = wide && editorial ? px + size + 76 : m,
    tw = wide ? w - size - 50 - 76 - m : w - 2 * m;
  c.imageSmoothingQuality = "high";
  c.textBaseline = "top";
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  // A set of offset outlines frames the original photo without touching its pixels.
  c.save();
  c.strokeStyle = accent;
  c.lineWidth = 2;
  c.globalAlpha = 0.29;
  for (let i = 0; i < 6; i++) {
    c.beginPath();
    c.arc(
      px + size * 0.53,
      py + size * 0.49,
      size * (0.57 + 0.023 * i),
      0,
      Math.PI * 2,
    );
    c.stroke();
  }
  c.restore();
  const logoSize = wide ? 70 : 66;
  if (logo) {
    panel(c, tx, top - 8, logoSize, logoSize, 12, "#ffffff");
    fit(c, logo, tx + 5, top - 3, logoSize - 10, logoSize - 10);
  }
  const bx = tx + (logo ? logoSize + 18 : 0);
  c.fillStyle = fg;
  c.font = "bold " + (wide ? 40 : 38) + "px Arial,sans-serif";
  c.fillText(art.brand.trim(), bx, top + 6, tw - (bx - tx));
  const ruleY = top + (wide ? 88 : 76);
  c.globalAlpha = 0.35;
  c.fillRect(tx, ruleY, tw, 2);
  c.globalAlpha = 1;
  const eyebrow = (promo.label || art.category).trim().toUpperCase();
  c.font = "bold " + (wide ? 23 : 22) + "px Arial,sans-serif";
  c.letterSpacing = "3px";
  c.fillText(eyebrow, tx, ruleY + (wide ? 78 : tall ? 52 : 22), tw);
  c.letterSpacing = "0px";
  const fontRule = (d.font === "serif" ? "normal " : "bold ") + "SIZE " + font;
  const hy = wide ? ruleY + 140 : tall ? ruleY + 105 : ruleY + 66;
  const hh = wide ? 294 : tall ? 232 : 129;
  headline(
    c,
    promo.heading,
    tx,
    hy,
    tw,
    hh,
    wide ? 102 : tall ? 96 : 72,
    fontRule,
  );
  const radius =
    d.frame === "square" ? 0 : d.frame === "pill" ? size * 0.22 : 38;
  c.save();
  panel(c, px, py, size, size, radius, "#ffffff");
  c.clip();
  fit(c, photo, px, py, size, size);
  c.restore();
  const footY = wide ? h - 145 : tall ? h - 303 : h - 114;
  if (ribbon) {
    panel(
      c,
      wide ? tx - 18 : 0,
      footY - 25,
      wide ? tw + 36 : w,
      h - footY + 25,
      0,
      d.accent,
    );
    c.fillStyle = ink(d.accent);
  } else {
    c.fillStyle = fg;
    c.globalAlpha = 0.4;
    c.fillRect(tx, footY - 25, tw, 2);
    c.globalAlpha = 1;
  }
  const caption = art.category || "Collection";
  c.font = "bold " + (wide ? 32 : 30) + "px Arial,sans-serif";
  c.fillText(caption, tx, footY + 4, tw * (art.includePrice ? 0.52 : 0.88));
  if (art.includePrice) {
    c.textAlign = "right";
    c.fillText(
      money(art.price) + " USD · " + art.market,
      tx + tw,
      footY + 4,
      tw * 0.45,
    );
    c.textAlign = "left";
  } else {
    c.save();
    c.translate(tx + tw - 23, footY + 20);
    c.strokeStyle = String(c.fillStyle);
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(-16, 16);
    c.lineTo(16, -16);
    c.lineTo(16, 11);
    c.moveTo(16, -16);
    c.lineTo(-11, -16);
    c.stroke();
    c.restore();
  }
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(Error("PNG unavailable"))),
      "image/png",
    ),
  );
}
