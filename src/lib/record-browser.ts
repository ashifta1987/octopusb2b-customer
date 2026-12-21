"use server";

import { cookies, headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function recordBrowser() {
  const jar = await cookies();
  const name = "__Host-octo-browser";
  const existing = jar.get(name)?.value;
  const id = existing && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(existing)
    ? existing : crypto.randomUUID();
  const db = await createClient() as unknown as SupabaseClient;
  const { data, error } = await db.rpc("customer_record_browser", {
    browser_id: id, agent: (await headers()).get("user-agent")?.slice(0, 1024) ?? "",
  });
  if (error || data !== true) return false;
  jar.set(name, id, {
    path: "/", httpOnly: true, secure: true, sameSite: "lax", maxAge: 90 * 86400,
  });
  return true;
}
