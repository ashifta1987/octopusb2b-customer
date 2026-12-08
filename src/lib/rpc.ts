import type { PostgrestError } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

type Functions = Database["public"]["Functions"];
export type FnName = keyof Functions;
export type FnArgs<F extends FnName> = Functions[F]["Args"];
export type FnReturns<F extends FnName> = Functions[F]["Returns"];

/**
 * Typed wrapper around `supabase.rpc`.
 *
 * With 1,198 functions in the schema, supabase-js's generic inference for
 * `.rpc()` collapses to `never` (the same reason table selects need
 * `.returns<T>()`). This wrapper takes the argument and return types straight
 * from the generated `Functions` map, so a wrong function name, a wrong
 * argument or a wrong field on the result still fails to compile.
 *
 * It adds no behaviour: it calls `supabase.rpc(fn, args)` and nothing else.
 */
/** Any Supabase client (browser or server). Kept structural on purpose: naming
 *  the full SupabaseClient<Database> generic here makes TypeScript give up. */
type AnyClient = { rpc: unknown };

export async function rpc<F extends FnName>(
  supabase: AnyClient,
  fn: F,
  ...args: FnArgs<F> extends Record<PropertyKey, never> ? [] : [FnArgs<F>]
): Promise<{ data: FnReturns<F> | null; error: PostgrestError | null }> {
  const call = (supabase.rpc as (fn: string, args?: object) => PromiseLike<{
    data: unknown;
    error: PostgrestError | null;
  }>).bind(supabase);
  const { data, error } = await call(fn as string, args[0] as object | undefined);
  return { data: (data as FnReturns<F> | null) ?? null, error };
}
