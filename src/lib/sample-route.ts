export const sampleId = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const isSampleCheckout = (path: string) =>
  /^\/(?:dropshipping|dropship-catalogue)\/[\w-]{1,128}\/sample\/checkout\/?$/.test(path);

// A Google return URL carries a selection only. Never forward address fields,
// auth parameters, payment details or client-supplied prices.
export function checkoutReturn(path: string, params: URLSearchParams) {
  const id = path.split("/")[2];
  if (!isSampleCheckout(path) || !sampleId.test(id)) return "/dropshipping";
  const variant = params.get("variant") ?? "";
  const qty = params.get("qty") ?? "";
  const country = params.get("country")?.toUpperCase() ?? "";
  const service = params.get("service")?.toUpperCase() ?? "";
  const base = "/dropshipping/" + id + "/sample";
  if (!sampleId.test(variant) || !/^[123]$/.test(qty) || !/^[A-Z]{2}$/.test(country)) return base;
  const safe = new URLSearchParams({variant, qty, country});
  if (/^OCT-[A-Z0-9]{2,6}$/.test(service)) safe.set("service", service);
  return base + "/checkout?" + safe.toString();
}
