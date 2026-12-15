import { getCountryCallingCode, isSupportedCountry, parsePhoneNumberFromString } from "libphonenumber-js";

export function callingPrefix(country: string) {
  return isSupportedCountry(country) ? "+" + getCountryCallingCode(country) : "";
}

// An existing draft or an autofilled number may already include the dial code.
export function localInput(country: string, raw: string) {
  const prefix = callingPrefix(country);
  const compact = raw.replace(/[\s().-]/g, "").replace(/^00/, "+");
  return prefix && compact.startsWith(prefix) ? compact.slice(prefix.length) : raw;
}

export function internationalPhone(country: string, raw: string) {
  const value = raw.trim().replace(/^00/, "+");
  if (!/^\+?[\d\s().-]+$/.test(value)) return null;
  const options = isSupportedCountry(country) ? { defaultCountry: country, extract: false } : { extract: false };
  const phone = parsePhoneNumberFromString(value, options);
  if (!phone?.isPossible()) return null;
  const prefix = callingPrefix(country);
  if (prefix && ("+" + phone.countryCallingCode !== prefix || (phone.country && phone.country !== country))) return null;
  return phone.number;
}
