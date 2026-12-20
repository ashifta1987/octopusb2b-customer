// Shared with the first-visit catalogue. Display order only, never shipping eligibility.
const markets = ["GB", "US", "AE", "DE", "FR", "AU", "CA", "SA", "IN", "NL"];
const alphabetical = new Intl.Collator("en", { sensitivity: "base" });

export function shippingMarkets(countries: readonly (readonly [string, string])[], selected = "") {
  const available = new Map(countries);
  const preferred = markets.filter(code => available.has(code));
  if (preferred.includes(selected)) {
    preferred.splice(preferred.indexOf(selected), 1);
    preferred.unshift(selected);
  }
  const first = preferred.map(code => [code, available.get(code)!] as const);
  for (const code of preferred) available.delete(code);
  const rest = [...available].sort((a,b) => alphabetical.compare(a[1], b[1]));
  return { rows: [...first, ...rest], count: first.length };
}
