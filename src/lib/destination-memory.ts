/**
 * Destination memory for the dropship catalogue.
 *
 * The merchant's last-used destination country and postcode are kept in two
 * small first-party cookies so every catalogue page opens on the same market.
 * United Kingdom is the house default until the merchant picks another.
 */
export const COUNTRY_COOKIE = "ds_country";
export const POSTCODE_COOKIE = "ds_postcode";
export function scopedPostcode(raw:string|undefined,scope:string,country:string) {
  const [owner,market,code]=raw?.split("|")??[];
  return scope && owner===scope && market===country ? cleanPostcode(code) : "";
}
export const DEFAULT_COUNTRY = "GB";

/** One year, in seconds. */
export const DESTINATION_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function cleanCountry(v: string | undefined | null): string | null {
  if (!v) return null;
  const c = v.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : null;
}

export function cleanPostcode(v: string | undefined | null): string {
  if (!v) return "";
  const p = v.trim().slice(0, 20);
  return /^[\p{L}\p{N} -]{0,20}$/u.test(p) ? p : "";
}

/**
 * Pick the destination to show: explicit URL choice, then the remembered
 * cookie, then the UK default, then whatever the caller offers as fallback.
 * Only countries in `allowed` are honoured.
 */
export function resolveDestination(opts: {
  param: string | undefined;
  cookie: string | undefined;
  allowed: string[];
  fallback?: string;
}): string | undefined {
  const { allowed } = opts;
  for (const candidate of [cleanCountry(opts.param), cleanCountry(opts.cookie), DEFAULT_COUNTRY]) {
    if (candidate && allowed.includes(candidate)) return candidate;
  }
  return opts.fallback ?? allowed[0];
}

/* ------------------------------------------------------------------ */
/* Postcode recognition, used by the picker's search box.              */
/* ------------------------------------------------------------------ */

type Hint = { re: RegExp; countries: string[] };

/**
 * Loose, full-match patterns on the query with spaces and hyphens removed.
 * Several countries share a plain-digit format, so a match is a suggestion
 * list rather than a single answer. Order inside each list is by likelihood
 * for this catalogue's merchants.
 */
const hints: Hint[] = [
  // UK outward code alone (SW1A, M1, EC1) or full postcode (SW1A1AA)
  { re: /^[A-Z]{1,2}\d[A-Z\d]?$/, countries: ["GB"] },
  { re: /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/, countries: ["GB"] },
  // Canada A1A1A1, partial A1A
  { re: /^[A-Z]\d[A-Z](\d[A-Z]\d)?$/, countries: ["CA"] },
  // Netherlands 1234AB
  { re: /^\d{4}[A-Z]{2}$/, countries: ["NL"] },
  // Ireland Eircode D02X285
  { re: /^[A-Z]\d{2}[A-Z\d]{4}$/, countries: ["IE"] },
  // Malta ABC1234
  { re: /^[A-Z]{3}\d{4}$/, countries: ["MT"] },
  // Argentina A1234ABC
  { re: /^[A-Z]\d{4}[A-Z]{3}$/, countries: ["AR"] },
  // Brazil 12345678 / 12345-678
  { re: /^\d{8}$/, countries: ["BR"] },
  // Japan 1234567 / Portugal 1234-567
  { re: /^\d{7}$/, countries: ["JP", "PT"] },
  // Six digits: India, China, Singapore, Russia, Kazakhstan, Nigeria, Vietnam
  { re: /^\d{6}$/, countries: ["IN", "CN", "SG", "RU", "KZ", "NG", "VN", "BY", "UZ"] },
  // US ZIP+4
  { re: /^\d{9}$/, countries: ["US"] },
  // Five digits: US first, then the big European and Asian markets
  { re: /^\d{5}$/, countries: ["US", "DE", "FR", "IT", "ES", "MX", "TR", "SE", "FI", "PL", "MY", "TH", "KR", "SA", "ID", "PK", "EG", "MA", "IQ", "JO", "KW", "CZ", "SK", "HR", "LK", "DZ"] },
  // Four digits: Australia, New Zealand, Austria, Belgium, Switzerland, Denmark, Norway, Hungary, South Africa, Philippines
  { re: /^\d{4}$/, countries: ["AU", "NZ", "AT", "BE", "CH", "DK", "NO", "HU", "ZA", "PH", "LU", "BG", "CY", "PT", "AR", "BD", "ET", "GE", "AM", "AL", "MD", "MK", "SI", "TN", "PY", "GT", "SV", "NI", "PA", "CV", "LR"] },
  // Three digits: Iceland, Faroe Islands, Guinea-Bissau
  { re: /^\d{3}$/, countries: ["IS", "FO", "GW", "PG", "OM", "LS"] },
];

/** Countries whose postcode format the query could belong to, best guess first. */
export function postcodeCountries(query: string): string[] {
  const q = query.toUpperCase().replace(/[\s-]/g, "");
  if (!q || !/\d/.test(q) || !/^[A-Z\d]{2,10}$/.test(q)) return [];
  const out: string[] = [];
  for (const h of hints) if (h.re.test(q)) for (const c of h.countries) if (!out.includes(c)) out.push(c);
  return out;
}
