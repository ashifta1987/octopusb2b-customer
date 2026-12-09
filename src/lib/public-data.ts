import { unstable_cache } from "next/cache";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/lib/database.types";
import { CATEGORY_COLUMNS, type Category } from "@/lib/types";

/**
 * A Supabase client with NO cookies, so it is always the anonymous role.
 *
 * Only for data that is the same for every visitor. Using the request's
 * signed-in client inside a cache would store one person's rows and serve
 * them to the next — this client cannot, because it has no session at all.
 */
function publicClient() {
  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => [], setAll: () => {} } },
  );
}

/**
 * Category names and the number of live products in each, for the catalogue
 * tabs. Identical for everyone, and it changes when the catalogue changes,
 * not per request — it was costing every visitor a full read of every
 * product's category just to draw the tab counts.
 */
export const getCatalogueFacets = unstable_cache(
  async () => {
    const supabase = publicClient();
    const [cats, rows] = await Promise.all([
      supabase.from("categories").select(CATEGORY_COLUMNS).returns<Category[]>(),
      supabase.from("products").select("category_id").returns<{ category_id: string | null }[]>(),
    ]);
    if (cats.error) console.error("[facets] categories failed:", cats.error.message);
    if (rows.error) console.error("[facets] category counts failed:", rows.error.message);

    const counts: Record<string, number> = {};
    for (const r of rows.data ?? []) if (r.category_id) counts[r.category_id] = (counts[r.category_id] ?? 0) + 1;
    return {
      names: Object.fromEntries((cats.data ?? []).map((c) => [c.id, c.name])) as Record<string, string>,
      counts,
      total: rows.data?.length ?? 0,
    };
  },
  ["catalogue-facets"],
  { revalidate: 300, tags: ["catalogue"] },
);

/**
 * Turnkey category names and their counts, for the catalogue tabs. The same
 * for everyone, so it is cached rather than read per visitor: drawing the
 * tabs was pulling the category of all 300 projects on every page load.
 */
export const getTurnkeyFacets = unstable_cache(
  async () => {
    const supabase = publicClient();
    const { data, error } = await supabase
      .from("turnkey_projects")
      .select("category")
      .returns<{ category: string }[]>();
    if (error) console.error("[facets] turnkey categories failed:", error.message);

    const counts = new Map<string, number>();
    for (const r of data ?? []) counts.set(r.category, (counts.get(r.category) ?? 0) + 1);
    return {
      categories: [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
      total: data?.length ?? 0,
    };
  },
  ["turnkey-facets"],
  { revalidate: 300, tags: ["turnkey"] },
);

/** Headline catalogue sizes for the dashboard cards. Public and identical for everyone. */
export const getHomeCounts = unstable_cache(
  async () => {
    const supabase = publicClient();
    const [p, t] = await Promise.all([
      supabase.from("products").select("id", { count: "exact", head: true }),
      supabase.from("turnkey_projects").select("project_id", { count: "exact", head: true }),
    ]);
    if (p.error) console.error("[facets] product count failed:", p.error.message);
    if (t.error) console.error("[facets] turnkey count failed:", t.error.message);
    return { products: p.count ?? 0, turnkey: t.count ?? 0 };
  },
  ["home-counts"],
  { revalidate: 300, tags: ["catalogue", "turnkey"] },
);
