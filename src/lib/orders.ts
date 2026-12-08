import type { createClient } from "@/lib/supabase/server";
import { ORDER_REF_COLUMNS, type OrderRef } from "@/lib/types";

type Server = Awaited<ReturnType<typeof createClient>>;

/** Look up order codes for a set of order ids. RLS scopes the rows; no org filter. */
export async function orderRefs(
  supabase: Server,
  ids: (string | null)[],
  where: string,
): Promise<Map<string, OrderRef>> {
  const unique = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  if (unique.length === 0) return new Map();
  const { data, error } = await supabase
    .from("orders")
    .select(ORDER_REF_COLUMNS)
    .in("id", unique)
    .returns<OrderRef[]>();
  if (error) console.error(`[${where}] orders lookup failed:`, error.message);
  return new Map((data ?? []).map((o) => [o.id, o]));
}
