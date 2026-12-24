"use server";

import { getViewer } from "@/lib/viewer";
import { storeError, type Draft } from "@/lib/store-builder";

type Failed = { ok: false; message: string; conflict: boolean };

/** The ds_store_* functions find the company, role and stock themselves, so nothing about them is sent from the browser. */
async function call(name: "ds_store_save", args: object, fallback: string): Promise<{ ok: true; data: Record<string, unknown> } | Failed> {
  const { supabase, user } = await getViewer();
  if (!user) return { ok: false, conflict: false, message: "Sign in again to continue." };
  const client = supabase as unknown as { rpc(name: string, args: object): PromiseLike<{ data: Record<string, unknown> | null; error: { message: string } | null }> };
  const { data, error } = await client.rpc(name, args);
  if (!error && data) return { ok: true, data };
  if (error) console.error("[store-builder]", name, error.message);
  return { ok: false, conflict: /^STORE_CHANGED/.test(error?.message ?? ""), message: storeError(error?.message ?? "", fallback) };
}

export async function saveDraft(draft: Draft, revision: number): Promise<{ ok: true; revision: number } | Failed> {
  const r = await call("ds_store_save", { p_draft: draft, p_revision: revision }, "Your changes could not be saved.");
  return r.ok ? { ok: true, revision: Number(r.data.revision) } : r;
}
