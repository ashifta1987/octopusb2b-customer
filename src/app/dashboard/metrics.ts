export const day = 86400000;

export function period(days: number, now: number) {
  const start = now - days * day;
  const previous = start - days * day;
  return function split<T extends { created_at: string }>(rows: T[]) {
    const current: T[] = [],
      prior: T[] = [];
    const bins = Array<number>(10).fill(0);
    for (const row of rows) {
      const t = Date.parse(row.created_at);
      if (!Number.isFinite(t) || t < previous || t > now) continue;
      if (t < start) prior.push(row);
      else {
        current.push(row);
        bins[Math.min(9, Math.floor(((t - start) * 10) / (now - start)))]++;
      }
    }
    return { current, prior, bins };
  };
}

export function totals<T extends { currency: string }>(
  rows: T[],
  amount: (row: T) => number,
) {
  const sums = new Map<string, number>();
  for (const row of rows) {
    const currency = row.currency?.trim().toUpperCase();
    const n = amount(row);
    if (!currency || !Number.isSafeInteger(n)) return null;
    const sum = (sums.get(currency) ?? 0) + n;
    if (!Number.isSafeInteger(sum)) return null;
    sums.set(currency, sum);
  }
  return [...sums.entries()].sort(([a], [b]) => a.localeCompare(b));
}

// Don't present partial pages as account totals when a query fails or changes during paging.
export async function collect<T extends { id: string }>(
  fetchPage: (start: number) => PromiseLike<{
    data: T[] | null;
    count: number | null;
    error: unknown;
  }>,
) {
  const rows: T[] = [];
  const seen = new Set<string>();
  let expected: number | undefined;
  for (;;) {
    const { data, count, error } = await fetchPage(rows.length);
    if (
      error ||
      !data ||
      count == null ||
      (expected !== undefined && expected !== count)
    )
      return null;
    expected = count;
    for (const row of data) {
      if (seen.has(row.id)) return null;
      seen.add(row.id);
      rows.push(row);
    }
    if (rows.length === count) return rows;
    if (!data.length || rows.length > count || rows.length >= 10000)
      return null;
  }
}
