/**
 * Turnkey category tabs, with the overlapping ones folded together.
 *
 * The 300 stored rows carry 26 category strings, several of which name the
 * same thing: "Light industry", "Light industry & factory" and "Light
 * industry & manufacturing"; "Construction & building" and "Construction &
 * building materials". The audit of 9 Dec asked for them merged. Cleaning the
 * column is still the right fix (GAPS.md) — this folds them for display only,
 * and nothing here is hard-coded to the values in the table today, so a new
 * category inherits the same rule.
 *
 * The rule: a category's heading is the part before its first "&". A stored
 * value with no "&" is its own heading. One tab therefore filters on every
 * stored value under it, with `.in()`, instead of one `.eq()`.
 */

/** The heading a stored category belongs under. */
export function headingFor(stored: string): string {
  const head = stored.split("&")[0].trim();
  return head || stored.trim();
}

export type CategoryGroup = {
  /** What the tab says, and what travels in the `category` search param. */
  label: string;
  /** Every stored `turnkey_projects.category` value the tab covers. */
  stored: string[];
  count: number;
};

/** Fold `[stored, count]` pairs into tabs, largest first. */
export function groupCategories(pairs: readonly (readonly [string, number])[]): CategoryGroup[] {
  const byHeading = new Map<string, CategoryGroup>();
  for (const [stored, count] of pairs) {
    const label = headingFor(stored);
    const key = label.toLowerCase();
    const g = byHeading.get(key);
    if (g) {
      g.stored.push(stored);
      g.count += count;
    } else {
      byHeading.set(key, { label, stored: [stored], count });
    }
  }
  return [...byHeading.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/**
 * The stored values a `category` search param selects. An unknown value is
 * returned as itself, so an old bookmarked link still filters on something.
 */
export function storedForLabel(label: string, groups: CategoryGroup[]): string[] {
  const g = groups.find((x) => x.label.toLowerCase() === label.toLowerCase());
  return g ? g.stored : [label];
}
