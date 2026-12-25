import type { SupabaseClient } from "@supabase/supabase-js";
import { getViewer } from "@/lib/viewer";

export const draftFields = ["title","qty","target","spec","reference","city","country","needed_timing","needed_by","incoterm","sea_estimate"] as const;
export type Draft = Partial<Record<typeof draftFields[number],string>>;
export function readFields(raw: Record<string,unknown> | null): Draft {
  return Object.fromEntries(draftFields.flatMap(k=>typeof raw?.[k] === "string" ? [[k,raw[k]]] : []));
}

export async function draftScope(productId?:string) {
  const {supabase,user,orgIds}=await getViewer();
  if (!user || orgIds.length!==1) return null;
  const key={author:user.id,org_id:orgIds[0],product:productId || "custom"};
  // The generated snapshot predates this private, RLS-protected table.
  const table=(supabase as unknown as SupabaseClient).from("customer_quote_drafts");
  return { key,table };
}
