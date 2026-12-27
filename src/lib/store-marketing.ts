import { themes, type Preset } from "./store-design.ts";
import type { HostedItem } from "./hosted-store.ts";
import { validId } from "./studio-content.ts";

type Listing = Pick<
  HostedItem,
  "category" | "title" | "image" | "priceCents" | "available"
> & { id: string };
type Profile = {
  match: RegExp;
  group: string;
  choices: Preset["id"][];
  headline: string;
};
const profiles: Profile[] = [
  {
    match:
      /kitchen|dishwash|cookware|cleaning|tableware|storage|household|home décor|furniture|bedding/i,
    group: "Home & kitchen",
    choices: ["linen", "porcelain", "harbour"],
    headline: "Everyday essentials, thoughtfully chosen",
  },
  {
    match: /cosmetic|beauty|skincare|personal care|makeup|perfume|hair care/i,
    group: "Beauty",
    choices: ["halo", "petal", "silk"],
    headline: "A moment for yourself",
  },
  {
    match:
      /electronic|phone|cable|charger|computer|audio|gadget|digital|lighting/i,
    group: "Technology",
    choices: ["circuit", "module", "nova"],
    headline: "Meet your everyday tech",
  },
  {
    match: /fitness|cycling|yoga|sport|exercise|camping|outdoor/i,
    group: "Sport & outdoors",
    choices: ["alpine", "pace", "matchpoint"],
    headline: "For the days you move",
  },
  {
    match:
      /clothing|apparel|jewell?ery|fashion|accessor|handbag|shoes|watches/i,
    group: "Fashion",
    choices: ["atelier", "muse", "maison"],
    headline: "Details that define your style",
  },
  {
    match: /garden|plant|wood|natural|botanic/i,
    group: "Garden",
    choices: ["canopy", "sage", "grove"],
    headline: "A little closer to nature",
  },
  {
    match: /toys?|craft|party|gift|stationery/i,
    group: "Gifts & play",
    choices: ["cherry", "kiosk", "rocket"],
    headline: "Little finds, big smiles",
  },
];
const general: Profile = {
  match: /$^/,
  group: "Mixed collection",
  choices: ["pearl", "atelier", "harbour"],
  headline: "Discover the collection",
};
function profile(x: Pick<Listing, "title" | "category">) {
  return (
    profiles.find((p) => p.match.test(x.category)) ??
    profiles.find((p) => p.match.test(x.title)) ??
    general
  );
}
export function ideas(item: Pick<Listing, "title" | "category">) {
  const group = profile(item);
  if (
    group.group === "Home & kitchen" &&
    /dishwash|dish soap|sink organiser/i.test(item.title)
  ) {
    return {
      headline: "A tidier kitchen sink",
      brief:
        "Feature a dishwashing accessory by the kitchen sink. Use a warm editorial look, soft ivory and a deep green accent.",
    };
  }
  return {
    headline: group.headline,
    brief:
      "Create a short, specific " +
      group.group.toLowerCase() +
      " headline. Use an editorial layout with warm neutrals and a rich accent.",
  };
}
export function picks(selected: string[], items: Listing[]) {
  if (
    !selected.length ||
    selected.length > 20 ||
    new Set(selected).size !== selected.length
  )
    return;
  const counts = new Map<Profile, number>();
  for (const id of selected) {
    const x = items.find((i) => i.id === id);
    if (
      !validId(id) ||
      !x?.image ||
      !x.available ||
      !Number.isSafeInteger(x.priceCents) ||
      x.priceCents < 1
    )
      return;
    const p = profile(x);
    counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  const top = ranked[0][1] > selected.length / 2 ? ranked[0][0] : general;
  const order: Preset["id"][] = [...top.choices];
  if (selected.length >= 6) order.unshift("ledger");
  if (ranked.length > 1)
    order.splice(1, 0, ranked[top === general ? 0 : 1][0].choices[0]);
  const options = [...new Set(order)]
    .slice(0, 3)
    .map((id) => themes.find((t) => t.id === id)!);
  return { group: top.group, options };
}
export const formats = {
  banner: { label: "Website", width: 1920, height: 800 },
  square: { label: "Square", width: 1080, height: 1080 },
  portrait: { label: "Portrait", width: 1080, height: 1350 },
  story: { label: "Story", width: 1080, height: 1920 },
} as const;
export type Format = keyof typeof formats;
export function matchesListing(
  fresh: HostedItem,
  seen: Pick<Listing, "image" | "priceCents" | "title">,
) {
  return (
    !!fresh.available &&
    !!fresh.image &&
    fresh.image === seen.image &&
    fresh.title === seen.title &&
    Number.isSafeInteger(fresh.priceCents) &&
    fresh.priceCents > 0 &&
    fresh.priceCents === seen.priceCents
  );
}
export function photoAllowed(src: string) {
  return /^https:\/\/qrawnqpxvtjmgncxmffu\.supabase\.co\/storage\/v1\/object\/public\/dropship-media\/(?:[\w-]+\/)*[\w-]+\.(?:png|jpe?g|webp|avif)$/i.test(
    src,
  );
}
export function creativeName(brand: string, format: Format) {
  return (
    (brand
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 56) || "store") +
    "-" +
    format +
    ".png"
  );
}
