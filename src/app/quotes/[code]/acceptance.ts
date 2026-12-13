import type { createClient } from "@/lib/supabase/server";

// The pilot must never issue orders against a production project.
export function stagingAcceptance() {
  return process.env.VERCEL_ENV !== "production" &&
    process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") === "https://ydbxqrizjxpduqbgnwxg.supabase.co";
}

export async function currentTerms(sb: Awaited<ReturnType<typeof createClient>>) {
  const { data, error } = await sb.from("terms_versions").select("id, version")
    .eq("kind", "general").eq("status", "published")
    .order("published_at", { ascending: false }).limit(1)
    .returns<{ id: string; version: string }[]>();
  return error ? null : data?.[0] ?? null;
}
