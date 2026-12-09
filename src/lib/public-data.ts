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
