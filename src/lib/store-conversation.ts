import {
  priceForMargin,
  priceProduct,
  fillPrices,
  readDraft,
  type Draft,
  type StoreProduct,
  type ShippingMap,
} from "./store-builder.ts";
import { defaults, restyle, themes, readDesign } from "./store-design.ts";
import {
  freshContent,
  projectPromo,
  plain,
  readStudio,
  styles,
} from "./studio-content.ts";
import { starterPages } from "./store-pages.ts";
import { exactDesign } from "./design-proposal.ts";
import { readHostedStore } from "./hosted-store.ts";

export type Rule =
  { kind: "markup" | "margin"; bp: number } | { kind: "original" };
export function pricingRule(message: string): Rule | undefined {
  const s = message
    .toLowerCase()
    .replace(/mark[ -]up/g, "markup")
    .replace(/\bpercent\b/g, "%");
  if (
    /\b(keep|restore|reset|use) (the |my )?(original|saved|existing|current) prices?\b/.test(
      s,
    ) &&
    !s.includes("%")
  )
    return { kind: "original" };
  if (!/[%]|\b(markup|margin|discount|prices?|pricing|cheaper)\b|[$£€]/.test(s))
    return;
  if (
    /[$£€]|\b(discount|increase by|reduce|decrease|off|cheaper|instead of|without|don't|not|never|except|no)\b/.test(
      s,
    ) ||
    s.split("%").length !== 2
  )
    throw Error(
      "Specify one positive markup or margin, or say “restore saved prices”.",
    );
  const m =
    /(?:^|[\s,])(\d{1,3}(?:\.\d{1,2})?)\s*%\s*(markup|margin)\b/.exec(s) ||
    /\b(markup|margin)(?: to| of| at)?\s+(\d{1,3}(?:\.\d{1,2})?)\s*%/.exec(s);
  if (!m || (s.match(/\b(?:markup|margin)\b/g) || []).length !== 1)
    throw Error(
      "Did you mean markup on delivered cost or profit margin after fees? Try “40% markup” or “30% margin”.",
    );
  const kind = s.includes("markup") ? "markup" : "margin";
  const bp = Math.round(Number(m[1] === kind ? m[2] : m[1]) * 100);
  if (
    !Number.isInteger(bp) ||
    bp < 1 ||
    (kind === "margin" && (bp < 1500 || bp > 7000))
  )
    throw Error("Use a positive markup or a margin from 15% to 70%.");
  return { kind, bp };
}
export function checkMessage(message: string) {
  if (
    !plain(message, 360) ||
    message.trim().length < 3 ||
    /@|https?:|www\.|\b(?:password|secret|api key)\b/i.test(message)
  )
    throw Error("Use a short store request without private details or links.");
  if (
    /\b(?:publish|go live|checkout|charge|payments?|sourcing|suppliers?|import|shipping rates|worldwide|currency|change market|delete|place orders?)\b/i.test(
      message,
    )
  )
    throw Error(
      "I can prepare a private catalogue using the current market and My Products. Publishing, payments and sourcing are outside this chat.",
    );
  return pricingRule(message);
}
export function chosenItems(base: Draft, products: StoreProduct[]) {
  const ids = base.productIds.length
    ? base.productIds
    : products.slice(0, 20).map((p) => p.id);
  if (!ids.length || ids.length > 20 || new Set(ids).size !== ids.length)
    throw Error(
      "Choose 1 to 20 different dropshipping items for your store first.",
    );
  return ids.map((id) => {
    const item = products.find((p) => p.id === id);
    if (!item || item.minQty !== 1 || !item.image)
      throw Error("Check your selected photos and stock in My Products.");
    return item;
  });
}
export const lookFor = (d: Draft) =>
  d.design ??
  defaults(
    themes.find(
      (t) =>
        t.id ===
        (
          {
            sea: "harbour",
            rose: "muse",
            lime: "meadow",
            clay: "linen",
          } as const
        )[d.theme],
    )!,
  );
export function contextFor(d: Draft) {
  const a = lookFor(d);
  return [
    a.preset,
    a.paper,
    a.accent,
    a.font,
    a.frame,
    d.country,
    d.studio?.promo?.style || "no banner",
    d.studio?.pages?.length || 0,
    "pages",
  ].join(" ");
}
export function guide(message: string, draft: Draft) {
  const request = message.toLowerCase();
  const theme =
    themes.find((t) => request.includes(t.name.toLowerCase() + " theme"))?.id ??
    (/\bpremium|luxury\b/.test(request)
      ? "atelier"
      : /\bminimal\b/.test(request)
        ? "pearl"
        : /\bwarm(er)?\b/.test(request)
          ? "linen"
          : /\bdark\b/.test(request)
            ? "eclipse"
            : /\bcoastal\b/.test(request)
              ? "harbour"
              : "keep");
  const banner = /\b(remove|hide) (the )?(banner|promotion)\b/.test(request)
    ? "remove"
    : /\b(banners?|promotion)\b/.test(request)
      ? request.includes("ribbon")
        ? "ribbon"
        : request.includes("spotlight")
          ? "spotlight"
          : "editorial"
      : "keep";
  const pages =
    /\b(starter pages|add pages|information pages|all pages)\b/.test(request);
  const name =
    /(?:called|named|rename (?:it|the store) to) ["“]([^"”]+)["”]/i.exec(
      message,
    )?.[1] || "";
  const exact = exactDesign(
    { design: lookFor(draft), headline: draft.headline },
    message,
  );
  if (
    /\b(don't|never|without|except|not|no)\b/.test(request) ||
    (!exact &&
      theme === "keep" &&
      banner === "keep" &&
      !pages &&
      !name &&
      !pricingRule(message) &&
      !/\b(build|create|start)\b.*\b(store|shop)\b/.test(request))
  )
    throw Error(
      "Try a theme, a banner, starter pages, a markup or a margin. For other wording, use AI mode.",
    );
  return {
    name,
    theme,
    banner,
    pages,
    headline: "",
    bannerTitle: "",
    paper: exact?.design.paper || "",
    accent: exact?.design.accent || "",
    font: exact?.design.font || "keep",
    question: "",
  };
}
type Input = {
  base: Draft;
  current: Draft;
  products: StoreProduct[];
  shipping: ShippingMap;
  message: string;
  plan: unknown;
  guided: boolean;
};
export function revise({
  base,
  current,
  products,
  shipping,
  message,
  plan,
  guided,
}: Input) {
  const rule = checkMessage(message);
  const items = chosenItems(base, products);
  const ids = items.map((x) => x.id);
  const { name, headline, design, studio } = proposeAppearance(
    current,
    ids,
    plan,
    guided ? message : undefined,
  );
  const prices = {
    ...(rule?.kind === "original" ? base.prices : current.prices),
  };
  const next: Draft = {
    ...base,
    name,
    headline,
    design,
    studio,
    productIds: ids,
    prices,
  };
  const defaultsForMissing = fillPrices(items, next, shipping);
  const lines = items.map((p) => {
    const { cost } = priceProduct(p, next, shipping);
    if (!cost || !Number.isSafeInteger(cost))
      throw Error("Wait for verified delivery quotes for every selected item.");
    const price =
      rule?.kind === "markup"
        ? Math.ceil((cost * (10000 + rule.bp)) / 10000)
        : rule?.kind === "margin"
          ? priceForMargin(cost, base.feeBp, rule.bp)
          : prices[p.id] || defaultsForMissing?.[p.id];
    if (!price || !Number.isSafeInteger(price) || price > 999999999)
      throw Error("Unable to calculate a valid retail price.");
    prices[p.id] = price;
    const check = priceProduct(p, next, shipping);
    if (check.state !== "ok" || check.marginBp == null)
      throw Error(
        "The calculated price falls below the 15% minimum margin after fees. Try a higher markup or margin.",
      );
    return {
      title: p.title,
      price,
      previous: base.prices[p.id],
      margin: check.marginBp,
    };
  });
  const draft = readDraft(next);
  if (!draft.design || !draft.studio || !readStudio(studio, ids))
    throw Error("Check your design and content.");
  return { draft, lines, rule };
}
export function previewOf(d: Draft, products: StoreProduct[]) {
  const items = chosenItems(d, products);
  const studio = d.studio || freshContent();
  const store = readHostedStore({
    name: d.name,
    headline: d.headline,
    country: d.country,
    theme: d.theme,
    design: d.design,
    studio: { ...studio, promo: projectPromo(studio.promo, items) },
    email: d.email || "preview@example.invalid",
    returns: d.returns || "Returns information pending.",
    checkoutEnabled: false,
    products: items.map((p, i) => ({
      index: i + 1,
      title: p.title,
      description: studio.copy[p.id] || p.description,
      category: p.category,
      image: p.image,
      priceCents: d.prices[p.id],
      available: true,
      collections: studio.groups
        .filter((g) => g.ids.includes(p.id))
        .map((g) => g.title),
    })),
  });
  if (!store?.design || store.products.some((p) => !p.image)) return;
  return { ...store, email: d.email, design: store.design };
}

/** Shared creative step. No pricing, catalogue access, persistence or publication. */
export function proposeAppearance(
  current: Draft,
  ids: string[],
  plan: unknown,
  message?: string,
) {
  if (!ids.length || ids.length > 20) throw Error("Choose a store selection.");
  const v = plan as Record<string, unknown>;
  if (
    !v ||
    typeof v !== "object" ||
    typeof v.pages !== "boolean" ||
    !plain(v.question, 170)
  )
    throw Error("No valid store suggestion arrived.");
  if (v.question) throw Error(v.question);
  const safe = (x: unknown, n: number) => {
    if (
      !plain(x, n) ||
      /@|https?:|www\.|[%$£€]|\b(?:octopus|sanford|supplier|wholesale|sale|discount|checkout|free|guaranteed|shipping|delivery|stock|order now|payment)\b/i.test(
        x,
      )
    )
      throw Error("Check the requested brand or promotional text.");
    return x.trim();
  };
  const name = safe(v.name, 60) || current.name || "Everyday Edit";
  const headline = safe(v.headline, 80) || current.headline;
  const preset = themes.find((t) => t.id === v.theme);
  if (!preset && v.theme !== "keep") throw Error("Unknown theme.");
  const start = lookFor(current);
  const exact = message
    ? exactDesign({ design: start, headline }, message)
    : undefined;
  const design = readDesign(
    exact?.design ?? {
      ...(preset ? restyle(preset, start) : start),
      ...(v.accent ? { accent: v.accent } : {}),
      ...(v.paper ? { paper: v.paper } : {}),
      ...(v.font !== "keep" ? { font: v.font } : {}),
    },
  );
  if (!design) throw Error("Invalid design settings.");
  const studio = { ...(current.studio || freshContent()) };
  if (v.pages) {
    const old = studio.pages || [];
    studio.pages = [
      ...old,
      ...starterPages().filter((p) => !old.some((x) => x.slug === p.slug)),
    ];
  }
  if (v.banner === "remove") delete studio.promo;
  else if (v.banner !== "keep") {
    const style = styles.find((x) => x === v.banner);
    if (!style) throw Error("Unknown banner layout.");
    studio.promo = {
      style,
      heading: safe(v.bannerTitle, 80) || "A closer look",
      label: "In focus",
      product: ids[0],
    };
    studio.order = ["banner", ...studio.order.filter((x) => x !== "banner")];
  }
  return { name, headline, design, studio };
}
