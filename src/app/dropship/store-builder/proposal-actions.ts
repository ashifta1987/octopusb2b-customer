"use server";
import { cookies, headers } from "next/headers";
import { getViewer } from "@/lib/viewer";
import { savedStore, builderRows } from "@/lib/builder-catalogue";
import { consent } from "@/lib/store-mcp-server";
import { issuer, sku, productId } from "@/lib/store-mcp";
import { parseOptions, type PreviewOptions } from "@/lib/store-mcp-proposal";
import {
  approvedDraft,
  rebuild,
  type AccountReview,
  type Approval,
} from "@/lib/store-mcp-review";
import { builderParcel, builderPostcode } from "@/lib/store-builder-parcel";
import { POSTCODE_COOKIE, scopedPostcode } from "@/lib/destination-memory";
import { quoteBatch } from "@/lib/quote-batch";
import { readDraft } from "@/lib/store-builder";
import { saveDraft } from "./actions";

// Merchant session only. No bearer-token route or client-supplied products, parcel or costs.
async function load(
  options: PreviewOptions,
  revision: number,
): Promise<AccountReview | null> {
  const h = await headers();
  if (
    process.env.VERCEL_ENV !== "production" ||
    h.get("origin") !== issuer ||
    h.get("authorization") ||
    !options ||
    typeof options !== "object" ||
    Array.isArray(options) ||
    !Number.isSafeInteger(revision) ||
    revision < 1
  )
    return null;
  const spec = parseOptions(options);
  if (!spec) return null;
  const { supabase, user, orgIds } = await getViewer();
  if (!user || orgIds.length !== 1) return null;
  const [{ saved, off }, access] = await Promise.all([
    savedStore(supabase),
    consent("review"),
  ]);
  const selection = access?.product;
  if (
    off ||
    saved?.can_edit !== true ||
    saved.revision !== revision ||
    !selection ||
    selection.sku !== sku ||
    selection.market !== "GB" ||
    selection.currency !== "USD" ||
    !Number.isSafeInteger(selection.sellable) ||
    selection.sellable <= 0 ||
    !Number.isFinite(Date.parse(selection.checked_at))
  )
    return null;
  const draft = readDraft(saved.draft);
  if (
    draft.country !== "GB" ||
    draft.productIds.length !== 1 ||
    draft.productIds[0] !== productId ||
    !draft.prices[productId] ||
    draft.prices[productId] !== selection.retail_cents
  )
    return null;
  const rows = await builderRows(supabase, saved, new Set([productId]));
  if (rows?.length !== 1 || !rows[0].status.eligible) return null;
  const { row, offer } = rows[0];
  if (
    !offer ||
    row.product_id !== productId ||
    offer.id !== productId ||
    row.processing_cents == null ||
    offer.title !== selection.title ||
    offer.description !== selection.description ||
    offer.image !== selection.image
  )
    return null;
  const owner = user.id + ":" + orgIds[0];
  const savedCode = scopedPostcode(
    (await cookies()).get(POSTCODE_COOKIE)?.value,
    owner,
    "GB",
  );
  const parcel = builderParcel(row, "GB", builderPostcode("GB", savedCode));
  if (!parcel.parcel) return null;
  const res = await quoteBatch(JSON.stringify({ items: [parcel] }));
  if (!res.ok) return null;
  const { results } = await res.json();
  const rate = results?.[0]?.cheapest;
  if (
    results?.length !== 1 ||
    results[0].id !== productId ||
    !Number.isSafeInteger(rate?.priceMinor) ||
    rate.priceMinor <= 0
  )
    return null;
  return {
    owner,
    revision,
    draft,
    stock: selection.sellable,
    options: spec,
    item: {
      id: productId,
      title: offer.title,
      description: offer.description,
      category: row.category ?? "",
      image: offer.image,
      minQty: offer.minQty,
      goodsCents: offer.goods,
      handlingCents: row.processing_cents,
    },
    delivery: {
      cents: rate.priceMinor,
      daysMin: rate.daysMin,
      daysMax: rate.daysMax,
    },
  };
}

export async function beginAccountReview(
  options: PreviewOptions,
  revision: number,
) {
  try {
    const review = await load(options, revision);
    if (review) {
      rebuild(review);
      return review;
    }
  } catch {}
  return null;
}
export async function saveAccountProposal(approval: Approval) {
  const failure = {
    ok: false as const,
    message:
      "Could not confirm this draft. Reopen the review to check your selection, price and delivery.",
  };
  if (
    approval?.approved !== true ||
    !Array.isArray(approval.turns) ||
    approval.turns.length > 11
  )
    return failure;
  try {
    const current = await load(approval.options, approval.revision);
    if (!current) return failure;
    const next = approvedDraft(current, approval);
    const result = await saveDraft(next, current.revision);
    return result.ok && result.revision === current.revision + 1
      ? result
      : failure;
  } catch {
    return failure;
  }
}
