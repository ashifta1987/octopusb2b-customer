"use server";

import { getViewer } from "@/lib/viewer";
import { savedStore, builderRows } from "@/lib/builder-catalogue";
import { readPublicStore } from "@/lib/hosted-store-server";
import { hostedStoreStatus } from "./hosted-actions";
import { candidate, compareStore, type Difference } from "@/lib/store-review";
import { readDraft, type Draft } from "@/lib/store-builder";
import { draftKey } from "@/lib/store-agent";

type Outcome =
  | {
      ok: true;
      rows: Difference[];
      published: boolean;
      revision: number;
      count: number;
      checkedAt: string;
    }
  | { ok: false; message: string };
export async function reviewWebsite(input: Draft): Promise<Outcome> {
  try {
    const { user, orgIds, supabase } = await getViewer();
    if (!user || orgIds.length !== 1)
      return { ok: false, message: "Sign in with one merchant account." };
    const [{ saved, off }, status] = await Promise.all([
      savedStore(supabase),
      hostedStoreStatus(),
    ]);
    if (off || !saved?.can_edit || !status.ok)
      return {
        ok: false,
        message: "Could not verify your store and editing access.",
      };
    const draft = readDraft(saved.draft);
    if (!input || draftKey(draft) !== draftKey(readDraft(input)))
      return {
        ok: false,
        message:
          "The saved draft differs from this page. Wait for saving to finish, then retry or reload.",
      };
    if (!draft.productIds.length || draft.productIds.length > 20)
      return { ok: false, message: "Select 1–20 dropshipping items first." };
    const [rows, live] = await Promise.all([
      builderRows(supabase, saved, new Set(draft.productIds)),
      status.handle ? readPublicStore(status.handle) : null,
    ]);
    if (!rows)
      return {
        ok: false,
        message: "Could not check My Products. Please retry.",
      };
    const allowed = new Set(
      rows.filter((r) => r.status.eligible).map((r) => r.row.product_id),
    );
    const next = candidate(draft, saved.my_products, allowed);
    if (!next)
      return {
        ok: false,
        message:
          "Check your contact details, selection, prices, photos and available stock. Reload My Products before reviewing again.",
      };
    if (status.handle && !live)
      return {
        ok: false,
        message:
          "Your public catalogue is unavailable for comparison. Check product availability and try again.",
      };
    return {
      ok: true,
      rows: compareStore(live, next, status.handle ?? undefined),
      published: !!live,
      revision: saved.revision,
      count: next.products.length,
      checkedAt: new Date().toISOString(),
    };
  } catch {
    return { ok: false, message: "Could not complete this review. Try again." };
  }
}
