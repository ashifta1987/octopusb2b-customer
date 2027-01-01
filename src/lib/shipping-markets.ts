// Shared with the first-visit catalogue. Display order only, never shipping eligibility.
const markets = ["US", "GB", "AU", "NZ", "CA"];
const alphabetical = new Intl.Collator("en", { sensitivity: "base" });

export function shippingMarkets(countries: readonly (readonly [string, string])[], _selected = "") {
  const available = new Map(countries);
  const preferred = markets.filter(code => available.has(code));
  const first = preferred.map(code => [code, available.get(code)!] as const);
  for (const code of preferred) available.delete(code);
  const rest = [...available].sort((a,b) => alphabetical.compare(a[1], b[1]));
  return { rows: [...first, ...rest], count: first.length };
}
