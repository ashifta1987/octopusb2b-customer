import { isSampleCheckout, verifiedSampleReturn, sampleId } from "../../lib/sample-route";
import { guestHome, guestWebsite } from "../../lib/guest-website";

const catalogues = guestHome + "catalogue/";

// Only display trusted labels and bounded selection details before authentication.
// Never treat the incoming URL as a link, price, product name or account identity.
export function entryContext(next: unknown) {
  const raw = typeof next === "string" ? next : "";
  const [path, query] = raw.split("?");
  const params = new URLSearchParams(query);
  if (path === "/dropship/connected-sites/build") {
    return {
      kind: "dropshipping", label: "MCP AI Store Builder",
      title: "Continue to your store builder", detail: "",
      copy: "After you sign in, you’ll go straight to MCP AI Store Builder to choose products and connect your catalogue to ChatGPT or Claude.",
      back: guestHome, backLabel: "Back to website",
    };
  }
  if ((path === "/dropship/store-builder" || path === "/dropship/stores") || path === "/integrations") {
    const build = (path === "/dropship/store-builder" || path === "/dropship/stores");
    return {
      kind: "dropshipping", label: build ? "AI Store Builder" : "Shopify",
      title: build ? "Build your storefront" : "Manage your sales channels", detail: "",
      copy: build ? "Choose products, design your catalogue and review your prices." : "Review Shopify setup and your connected stores.",
      back: guestHome, backLabel: "Back to website",
    };
  }
  if (isSampleCheckout(path)) {
    const safe = verifiedSampleReturn(raw);
    const selection = safe && new URL(safe, "https://app.octopusb2b.com");
    const quantity = selection && selection.searchParams.get("qty");
    const country = selection && selection.searchParams.get("country");
    const back = selection ? guestWebsite(selection.pathname, selection.searchParams, "GET") : null;
    return {
      kind: "dropshipping", label: "Dropshipping", title: "Review your sample",
      detail: quantity && country ? (quantity === "1" ? "1 sample" : quantity + " samples") + " · Ship to " + country : "",
      copy: "Confirm delivery and check the full cost before you pay.",
      back: back ?? catalogues + "dropshipping", backLabel: back ? "Back to product" : "Browse dropshipping",
    };
  }
  const product = path.split("/")[2];
  if (path === "/dropshipping/" + product && sampleId.test(product)) {
    return {
      kind: "dropshipping", label: "Dropshipping", title: "Review this product", detail: "",
      copy: "Check availability and shipping before adding the product to your store.",
      back: catalogues + "dropshipping/" + product, backLabel: "Back to product",
    };
  }
  if ((path === "/sample" && params.has("product")) || (path === "/support/new" && params.has("sample") && !params.has("variant"))) {
    return {
      kind: "sourcing", label: "Sourcing", title: "Request a sample", detail: "",
      copy: "Ask about availability, sample pricing and delivery. You can review the cost before ordering.",
      back: catalogues + "sourcing", backLabel: "Browse sourcing",
    };
  }
  if (path === "/rfq" || path === "/cart") {
    const quantity = params.get("qty") ?? "";
    const country = params.get("country")?.toUpperCase() ?? "";
    return {
      kind: "sourcing", label: "Sourcing", title: path === "/cart" ? "Review your quote cart" : "Request a quote",
      detail: path === "/rfq" ? [/^[1-9]\d{0,8}$/.test(quantity) && "Qty " + Number(quantity).toLocaleString("en-US"),
        /^[A-Z]{2}$/.test(country) && "Ship to " + country].filter(Boolean).join(" · ") : "",
      copy: "Review your requirements before sending. You can decide whether to order after you get a quote.",
      back: catalogues + "sourcing", backLabel: "Browse sourcing",
    };
  }
  if (path === "/turnkey-projects/new") {
    const project = params.get("project_id") ?? "";
    const knownFormat = /^[a-z0-9][a-z0-9-]{0,127}$/.test(project);
    return {
      kind: "turnkey", label: "Turnkey", title: "Plan your project", detail: "",
      copy: "Tell us about your location, budget and opening date. No payment is due when you enquire.",
      back: catalogues + "turnkey" + (knownFormat ? "/" + project : ""), backLabel: knownFormat ? "Back to project" : "Browse projects",
    };
  }
  return null;
}
