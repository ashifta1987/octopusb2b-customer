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

// KYC can return only to a validated sample. Rebuild the URL to discard any
// address, price, quote token, or third-party redirect supplied by a caller.
export function verifiedSampleReturn(raw:unknown) {
  if (typeof raw !== "string" || raw.length > 512 || raw.includes("#")) return null;
  const split = raw.indexOf("?");
  if (split < 1) return null;
  const path = raw.slice(0,split);
  if (!isSampleCheckout(path)) return null;
  const safe = checkoutReturn(path,new URLSearchParams(raw.slice(split+1)));
  return isSampleCheckout(safe.split("?")[0]) ? safe : null;
}
