// Country selection always wins. Patterns rank suggestions, never certify delivery.
const shapes: [string, string][] = [
  ["A1A 1A1", "CA"],
  ["SW1A 1AA", "GB GG IM JE"],
  ["D02 X285", "IE"],
  ["1234 AB", "NL"],
  ["ABC 1234", "MT"],
  ["A1234ABC", "AR"],
  ["AB 12", "BM"],
  ["12345-678", "BR"],
  ["123-4567", "JP"],
  ["1234-567", "PT"],
  ["12-345", "PL"],
  ["123 45", "CZ GR SE SK"],
  [
    "1234",
    "AU NZ AT BE CH DK NO HU ZA PH LU BG CY BD ET GE AM AL MD MK SI TN CV PY PA AF AZ LI MZ NE VE",
  ],
  [
    "12345",
    "US DE FR IT ES MX FI MY TH KR TR SA ID PK EG MA IQ JO KW HR LK DZ NP KE KH BA BT CR CU DO EE GT HT LA LT ME MM MN PE PR RS SM UA UY VA VN ZM AX BL GF GP MQ RE YT PM MF AS GU MP VI PW FM MH",
  ],
  ["123456", "IN CN SG RU KZ NG BY UZ RO CO EC KG TJ TM TT"],
  ["1234567", "IL CL JP PT"],
  ["12345678", "BR"],
  ["12345-6789", "US PR"],
  ["123", "IS FO GW PG OM LS"],
  ["1234567890", "IR"],
];
const zeros = "0٠۰०০๐൦௦૦೦౦";
function asciiDigit(digit: string) {
  for (const zero of zeros.split("")) {
    const n = digit.charCodeAt(0) - zero.charCodeAt(0);
    if (n >= 0 && n < 10) return String(n);
  }
  return digit;
}
export function postalText(value: string) {
  return value
    .normalize("NFKC")
    .replace(/\p{Nd}/gu, asciiDigit)
    .toUpperCase()
    .replace(/[‐‑‒–—−]/g, "-");
}
const compact = (s: string) => postalText(s).replace(/[\s-]/g, "");
const split: Record<string, [RegExp, number, string]> = {
  CA: [/^[A-Z]\d[A-Z]\d[A-Z]\d$/, 3, " "],
  GB: [/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$|^GIR0AA$/, -3, " "],
  IE: [/^[A-Z]\d[\dW][A-Z0-9]{4}$/, 3, " "],
  NL: [/^\d{4}[A-Z]{2}$/, 4, " "],
  US: [/^\d{9}$/, 5, "-"],
  BR: [/^\d{8}$/, 5, "-"],
  JP: [/^\d{7}$/, 3, "-"],
  PT: [/^\d{7}$/, 4, "-"],
  PL: [/^\d{5}$/, 2, "-"],
  MT: [/^[A-Z]{3}\d{4}$/, 3, " "],
};
export function formatPostal(country: string, raw: string) {
  const value = postalText(raw).trim().replace(/\s+/g, " ");
  const code = compact(value);
  const rule = split[country];
  if (rule?.[0].test(code))
    return code.slice(0, rule[1]) + rule[2] + code.slice(rule[1]);
  if (["CZ", "GR", "SE", "SK"].includes(country) && /^\d{5}$/.test(code))
    return code.slice(0, 3) + " " + code.slice(3);
  return value;
}
export function postalHint(country: string) {
  if (country === "CA") return "K1A 0B1";
  if (country === "US") return "12345 or 12345-6789";
  return (
    shapes.find(([, codes]) => codes.split(" ").includes(country))?.[0] ??
    "If applicable"
  );
}
export function completePostal(country: string, raw: string) {
  const v = formatPostal(country, raw);
  if (!/^[\p{L}\p{N}][\p{L}\p{N} -]{1,19}$/u.test(v)) return false;
  if (country === "CA") return /^[A-Z]\d[A-Z] \d[A-Z]\d$/.test(v);
  if (country === "IN") return /^[1-9]\d{5}$/.test(v);
  if (country === "US") return /^\d{5}(-\d{4})?$/.test(v);
  return true;
}
type Entry = { codes: string[]; time: number };
type History = Record<string, Entry>;
const key = (scope: string) => "octopus.postal.v1." + scope;
function history(scope: string): History {
  const result: History = {};
  try {
    if (!scope) return result;
    const data = JSON.parse(localStorage.getItem(key(scope)) || "{}");
    for (const [country, entry] of Object.entries(data as History)) {
      if (
        !/^[A-Z]{2}$/.test(country) ||
        !Array.isArray(entry?.codes) ||
        !Number.isFinite(entry.time) ||
        Date.now() - entry.time > 365 * 86400000
      )
        continue;
      const codes = entry.codes
        .filter((v) => typeof v === "string" && completePostal(country, v))
        .slice(0, 8);
      if (codes.length) result[country] = { codes, time: entry.time };
    }
  } catch {
    /* Storage is optional. */
  }
  return result;
}
export function recentPostal(scope: string, country: string) {
  return history(scope)[country]?.codes ?? [];
}
export function rememberPostal(scope: string, country: string, raw: string) {
  if (!scope || !/^[A-Z]{2}$/.test(country)) return;
  const code = formatPostal(country, raw);
  const all = history(scope);
  if (!code) delete all[country];
  else if (completePostal(country, code)) {
    const previous = all[country]?.codes ?? [];
    all[country] = {
      codes: [code, ...previous.filter((c) => c !== code)].slice(0, 8),
      time: Date.now(),
    };
  } else return;
  try {
    localStorage.setItem(key(scope), JSON.stringify(all));
  } catch {
    /* Private browsing or quota. */
  }
}
export function lastDestination(scope: string, allowed: string[]) {
  const all = history(scope);
  return (
    Object.keys(all)
      .filter((c) => allowed.includes(c))
      .sort((a, b) => all[b].time - all[a].time)[0] ?? ""
  );
}
const skeleton = (v: string) =>
  compact(v).replace(/[A-Z]/g, "A").replace(/\d/g, "1");
export function matchPostal(scope: string, raw: string) {
  const q = compact(raw);
  if (!q || q.length > 20) return [];
  const all = history(scope);
  const matches = new Set(
    Object.keys(all)
      .filter((c) => all[c].codes.some((v) => compact(v).startsWith(q)))
      .sort((a, b) => all[b].time - all[a].time),
  );
  if (!/\d/.test(q)) return q.length >= 2 ? [...matches] : [];
  if (split.IE[0].test(q)) matches.add("IE");
  if (/^[A-Z]\d[A-Z](?:\d(?:[A-Z]\d?)?)?$/.test(q)) matches.add("CA");
  if (/^[A-Z]{1,2}\d[A-Z\d]?(?:\d[A-Z]{2})?$/.test(q)) matches.add("GB");
  const signature = skeleton(q);
  const patterns = shapes.filter(
    ([pattern]) => skeleton(pattern) === signature,
  );
  // With unformatted digits show common plain formats first.
  const separated = /[ -]/.test(raw.trim());
  patterns.sort(
    ([a], [b]) =>
      Number(/[ -]/.test(b) === separated) -
      Number(/[ -]/.test(a) === separated),
  );
  for (const [, countries] of patterns)
    countries.split(" ").forEach((c) => matches.add(c));
  return [...matches];
}
export function postalChoice(scope: string, country: string, query: string) {
  const saved = recentPostal(scope, country);
  const q = compact(query);
  if (q && /\d/.test(q)) {
    const prior = saved.find((v) => compact(v).startsWith(q));
    if (
      prior &&
      (compact(prior) === q || !matchPostal("", query).includes(country))
    )
      return prior;
    if (country === "CA" && !completePostal(country, q)) return prior ?? q;
    if (
      matchPostal(scope, query).includes(country) &&
      completePostal(country, query)
    )
      return formatPostal(country, query);
  }
  return saved[0] ?? "";
}
