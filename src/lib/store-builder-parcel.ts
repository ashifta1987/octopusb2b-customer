import type { BrowserProduct } from "@/lib/customer-products";
import {
  needsPostcode,
  productParcel,
  validPostcode,
} from "@/lib/shipping-parcel";
import { samplePostcode } from "@/lib/sample-postcodes";

export function builderPostcode(country: string, saved?: string | null) {
  return saved && validPostcode(country, saved)
    ? saved
    : needsPostcode(country)
      ? (samplePostcode(country)?.postcode ?? "")
      : "";
}
export function builderParcel(
  r: BrowserProduct,
  country: string,
  postcode: string,
) {
  const flags = (
    r.restricted_flags &&
    typeof r.restricted_flags === "object" &&
    !Array.isArray(r.restricted_flags)
      ? r.restricted_flags
      : {}
  ) as Record<string, unknown>;
  const trial = productParcel(
    {
      weightG: r.weight_g ?? null,
      billedWeightG: null,
      hasBattery: r.has_battery ?? flags.battery === true,
      hasLiquid: flags.liquid === true,
      hasMagnet: flags.magnet === true,
      hasPowder: flags.powder === true,
    },
    r.dimensions_cm,
    country,
  )?.trial;
  return {
    id: r.product_id,
    parcel:
      trial && (postcode || !needsPostcode(country))
        ? { ...trial, ...(postcode ? { postcode } : {}) }
        : null,
  };
}
