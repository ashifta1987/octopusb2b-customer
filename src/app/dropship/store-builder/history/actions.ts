"use server";
import { getViewer } from "@/lib/viewer";
import { builderRows, savedStore } from "@/lib/builder-catalogue";
import { readDraft } from "@/lib/store-builder";
import {
  version,
  allowed,
  validSelection,
  type Change,
  type Library,
} from "@/lib/store-versions";

type Result =
  { data: Library; error?: never } | { error: string; data?: never };
type Payload = {
  revision: number;
  versions?: { snapshot: unknown; revision: number; at: string }[];
  names?: Record<number, string>;
  at?: string;
};
type RPC = (
  name: string,
  args: object,
) => Promise<{ data: Payload | null; error: { message: string } | null }>;
const changed =
  "The selection or saved draft changed. Refresh history and try again.";
const unavailable =
  "Could not verify your versions. Refresh history to try again.";
async function load() {
  const { user, orgIds, supabase } = await getViewer();
  if (!user || orgIds.length !== 1)
    return { error: "Sign in with one merchant account." } as const;
  const { saved, off } = await savedStore(supabase);
  if (off || saved?.can_edit !== true)
    return { error: "Store editing access is required." } as const;
  const draft = readDraft(saved.draft),
    ids = draft.productIds;
  if (!saved.revision || !ids.length || ids.length > 20)
    return {
      error: "Save a draft with 1 to 20 products from My Products first.",
    } as const;
  const client = supabase as unknown as { rpc: RPC };
  const [rows, history] = await Promise.all([
    builderRows(supabase, saved, new Set(ids)),
    client.rpc("ds_studio_version_action", {
      p_op: "list",
      p_expected: saved.revision,
      p_target: null,
      p_label: null,
      p_previous_label: null,
    }),
  ]);
  const h = history.data;
  if (
    history.error ||
    !h ||
    h.revision !== saved.revision ||
    !h.names ||
    !h.at ||
    !Array.isArray(h.versions)
  )
    return { error: unavailable } as const;
  const items: Library["items"] = [];
  for (const id of ids) {
    const entry = rows?.find(
      (x) => x.status.eligible && x.row.product_id === id && x.offer?.id === id,
    );
    if (!entry?.offer) continue;
    const { row, offer } = entry;
    items.push({
      id,
      title: offer.title,
      description: offer.description,
      image: offer.image,
      category: row.category ?? "",
      minQty: offer.minQty,
    });
  }
  if (!validSelection(draft, items))
    return {
      error:
        "Check stock, approved photos and prices for all selected dropshipping items in My Products.",
    } as const;
  const names = h.names;
  const current = version(
    saved.draft,
    ids,
    saved.revision,
    h.at,
    names[saved.revision] ?? "",
  );
  const past = h.versions
    .filter((v: { revision: number }) => v.revision < saved.revision)
    .map((v: { revision: number; at: string; snapshot: unknown }) =>
      version(v.snapshot, ids, v.revision, v.at, names[v.revision] ?? ""),
    );
  const base = {
    productIds: ids,
    prices: Object.fromEntries(ids.map((id) => [id, draft.prices[id]])),
    country: draft.country,
    email: draft.email,
    returns: draft.returns,
  };
  const data: Library = {
    current,
    past,
    base,
    items,
    scope: user.id + ":" + orgIds[0],
    checked: new Date().toISOString(),
  };
  return { data, client };
}
export async function designHistory(): Promise<Result> {
  try {
    const result = await load();
    return result.data ? { data: result.data } : { error: result.error };
  } catch {
    return { error: unavailable };
  }
}
export async function changeVersion(
  input: Change,
): Promise<{ error?: string; revision?: number }> {
  try {
    const result = await load();
    if (!result.data || !allowed(result.data, input)) return { error: changed };
    const { data, error } = await result.client.rpc(
      "ds_studio_version_action",
      {
        p_op: input.op,
        p_expected: input.revision,
        p_target: input.target,
        p_label: input.op === "name" ? input.label.trim() : null,
        p_previous_label: input.previous || null,
      },
    );
    if (error?.message.includes("VERSION_LIMIT"))
      return { error: "All 12 named slots are in use. Unpin a version first." };
    if (
      error ||
      data?.revision !== input.revision + (input.op === "restore" ? 1 : 0)
    )
      return { error: changed };
    return { revision: data.revision };
  } catch {
    return {
      error:
        "Could not confirm the change. Refresh history before trying again.",
    };
  }
}
