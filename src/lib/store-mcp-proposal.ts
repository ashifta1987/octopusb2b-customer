import { themes } from "./store-design.ts";
import { styles } from "./studio-content.ts";
import {
  readDraft,
  type Draft,
  type StoreProduct,
  type ShippingMap,
} from "./store-builder.ts";
import {
  proposeAppearance,
  revise,
  pricingRule,
  previewOf,
} from "./store-conversation.ts";

export const proposalSchema = {
  theme: {
    type: "string",
    enum: themes.map((t) => t.id),
    description:
      "Theme ID. Defaults to atelier. Premium: atelier, minimal: pearl, warm: linen, dark: eclipse, coastal: harbour.",
  },
  banner: {
    type: "string",
    enum: [...styles, "none"],
    description: "Featured selected item. Defaults to editorial.",
  },
  pages: {
    type: "string",
    enum: ["starter", "none"],
    description:
      "Include About, FAQ, Shipping and Contact starter pages. Defaults to starter.",
  },
  pricing: {
    type: "string",
    maxLength: 16,
    description:
      "Default saved. Only when explicitly requested use markup:40 for 40% on delivered cost or margin:30 for 30% after fees. The signed-in builder calculates this privately.",
  },
};
export function parseOptions(args: Record<string, unknown>) {
  if (Object.keys(args).some((k) => !Object.hasOwn(proposalSchema, k))) return;
  const {
    theme = "atelier",
    banner = "editorial",
    pages = "starter",
    pricing = "saved",
  } = args;
  const preset = themes.find((t) => t.id === theme);
  if (
    !preset ||
    typeof banner !== "string" ||
    !proposalSchema.banner.enum.some((b) => b === banner) ||
    !["starter", "none"].some((p) => p === pages) ||
    typeof pricing !== "string"
  )
    return;
  if (pricing !== "saved") {
    const match = /^(markup|margin):([1-9][0-9]{0,2}(?:\.[0-9]{1,2})?)$/.exec(
      pricing,
    );
    if (!match) return;
    try {
      pricingRule(match[2] + "% " + match[1]);
    } catch {
      return;
    }
  }
  return {
    theme: preset.id,
    banner,
    pages: pages === "starter" ? ("starter" as const) : ("none" as const),
    pricing,
  };
}
// A ChatGPT link can include referral attribution. It is never a tool argument.
export function parseLinkOptions(params: Record<string, unknown>) {
  const { utm_source, ...options } = params;
  if (utm_source !== undefined && utm_source !== "chatgpt.com") return;
  return parseOptions(options);
}
export type PreviewOptions = NonNullable<ReturnType<typeof parseOptions>>;
export function optionsLink(base: string, options: PreviewOptions) {
  const link = new URL(base);
  const original = parseOptions({})!;
  for (const k of Object.keys(original) as (keyof PreviewOptions)[])
    if (options[k] !== original[k]) link.searchParams.set(k, options[k]);
  return link.href;
}
export function instruction(opt: PreviewOptions) {
  const [kind, percent] = opt.pricing.split(":");
  return kind === "saved" ? "Use saved prices" : percent + "% " + kind;
}
export function appearance(opt: PreviewOptions) {
  return {
    theme: opt.theme,
    font: "keep",
    headline: "",
    name: "",
    question: "",
    banner: opt.banner === "none" ? "remove" : opt.banner,
    bannerTitle: "A closer look",
    pages: opt.pages === "starter",
  };
}
// Build the tool response from the same creative step as the Store Agent. No private draft fields.
export function describeProposal(opt: PreviewOptions, sku: string) {
  const { design, studio } = proposeAppearance(
    readDraft({}),
    [sku],
    appearance(opt),
  );
  const theme = themes.find((t) => t.id === design.preset)!;
  return {
    theme: theme.name,
    layout: theme.layout,
    background: design.paper,
    accent: design.accent,
    font: design.font,
    featured_sku: sku,
    banner: studio.promo?.style ?? "none",
    pages: studio.pages?.map((p) => p.label) ?? [],
    pricing_rule: instruction(opt),
    price_status:
      opt.pricing === "saved"
        ? "saved retail"
        : "calculate privately in Store Builder",
    requires_merchant_review: true,
  };
}
// The private preview starts from a single checked listing, never other draft products or content.
export function renderProposal(
  base: Draft,
  products: StoreProduct[],
  shipping: ShippingMap,
  opt: PreviewOptions,
) {
  if (
    products.length !== 1 ||
    base.productIds.length !== 1 ||
    base.productIds[0] !== products[0].id ||
    base.country !== "GB" ||
    !base.prices[products[0].id]
  )
    throw Error("Check your selection and saved UK price.");
  const initial = readDraft({
    name: base.name,
    headline: base.headline,
    theme: base.theme,
    country: "GB",
    feeBp: base.feeBp,
    productIds: [products[0].id],
    prices: { [products[0].id]: base.prices[products[0].id] },
  });
  const result = revise({
    base: initial,
    current: initial,
    products,
    shipping,
    message: instruction(opt),
    plan: appearance(opt),
    guided: false,
  });
  const store = previewOf(result.draft, products);
  if (!store || store.checkoutEnabled !== false)
    throw Error("Cannot show this selection. Refresh My Products.");
  return { store, line: result.lines[0] };
}
