"use server";

import { cookies } from "next/headers";
import { getViewer } from "@/lib/viewer";
import { savedStore, builderRows } from "@/lib/builder-catalogue";
import { readDraft, type Draft, type StoreProduct } from "@/lib/store-builder";
import { draftKey } from "@/lib/store-agent";
import { POSTCODE_COOKIE, scopedPostcode } from "@/lib/destination-memory";
import { needsPostcode, validPostcode } from "@/lib/shipping-parcel";
import { builderParcel, builderPostcode } from "@/lib/store-builder-parcel";
import { quoteBatch } from "@/lib/quote-batch";
import { checkLifetime, inspectLine, type DeliveryTerms, type InventoryResult } from "@/lib/store-readiness";

// Never trust client stock, costs, parcel details, organisation or price recommendations.
export async function inspectInventory(input: Draft): Promise<InventoryResult> {
  try {
    const {user, orgIds, supabase} = await getViewer();
    if (!user || orgIds.length !== 1) return {error:"Sign in with one merchant account."};
    const {saved, off} = await savedStore(supabase);
    if (off || saved?.can_edit !== true || !Number.isSafeInteger(saved.revision))
      return {error:"Store editing permission is required."};
    const draft = readDraft(saved.draft);
    if (!input || draftKey(draft) !== draftKey(readDraft(input)))
      return {error:"The draft changed. Wait for saving to finish or reload."};
    const ids = draft.productIds;
    if (!draft.country || !ids.length || ids.length > 20 || new Set(ids).size !== ids.length)
      return {error:"Select a destination and 1–20 different products."};
    const checkedAt = Date.now();
    const selected = new Set(ids);
    const rows = await builderRows(supabase, saved, selected);
    if (!rows) return {error:"Could not check My Products."};
    const selectionAtStart = JSON.stringify(rows);
    const jar = await cookies();
    const savedCode = scopedPostcode(jar.get(POSTCODE_COOKIE)?.value, user.id + ":" + orgIds[0], draft.country);
    if (needsPostcode(draft.country) && !validPostcode(draft.country, savedCode))
      return {error:"Choose a delivery postcode before checking final prices."};
    const postcode = builderPostcode(draft.country, savedCode);
    const items = rows.filter(x => x.status.eligible && ids.includes(x.row.product_id))
      .map(x => builderParcel(x.row,draft.country,postcode)).filter(x => x.parcel);
    const rates = new Map<string,{ cents: number; terms: DeliveryTerms }>();
    if (items.length) {
      const res = await quoteBatch(JSON.stringify({items}));
      if (!res.ok) return {error:res.status === 429 ? "Quote limit reached. Try again later." : "Cannot verify delivery prices. Retry the check."};
      const {results} = await res.json();
      if (!Array.isArray(results)) throw Error();
      const seen = new Set<string>();
      for (const r of results) {
        if (!items.some(p => p.id === r.id) || seen.has(r.id)) throw Error();
        seen.add(r.id);
        if (r.status !== 200 || !r.cheapest) continue;
        const {priceMinor, serviceCode, serviceName, daysMin, daysMax, dutyTerms} = r.cheapest;
        if (typeof serviceCode !== "string" || !serviceCode.trim() ||
            typeof serviceName !== "string" || !serviceName.trim() ||
            ![daysMin,daysMax].every(day => day === null || (Number.isSafeInteger(day) && day >= 0)) ||
            (daysMin !== null && daysMax !== null && daysMax < daysMin) ||
            ![null,"DDP","DAP"].includes(dutyTerms)) continue;
        rates.set(r.id, { cents:priceMinor, terms:{ serviceCode, serviceName, daysMin, daysMax, dutyTerms } });
      }
    }
    const lines = ids.map((id, i) => {
      const matches = rows.filter(x => x.row.product_id === id);
      const x = matches.length === 1 ? matches[0] : undefined;
      if (!x?.status.eligible || !x.offer || x.row.processing_cents == null) {
        return {id,title:x?.offer?.title || "Item " + (i+1),issue:x?.status.label || "Check selection in My Products",
          retail:draft.prices[id] || 0,delivery:null,cost:null,margin:null,minimum:null};
      }
      const product: StoreProduct = {...x.offer, category:x.row.category || "", goodsCents:x.offer.goods, handlingCents:x.row.processing_cents};
      const rate = rates.get(id);
      const line = inspectLine(draft, product, rate?.cents ?? null);
      return rate && line.delivery !== null ? {...line, terms:rate.terms} : line;
    });
    // A shipping request may outlive a second browser tab's changes.
    const final = await savedStore(supabase);
    if (final.off || final.saved?.can_edit !== true || final.saved.revision !== saved.revision ||
        draftKey(readDraft(final.saved.draft)) !== draftKey(draft))
      return {error:"The saved draft or permissions changed during the check. Reload before continuing."};
    // Stock, parcel dimensions and processing costs may change without a new saved revision.
    const current = await builderRows(supabase, final.saved, selected);
    if (!current || JSON.stringify(current) !== selectionAtStart)
      return {error:"Stock or product details changed while pricing delivery. Check again."};
    if (Date.now() - checkedAt >= checkLifetime)
      return {error:"The stock check expired while fetching delivery. Check again."};
    return {report:{lines,revision:saved.revision,checkedAt,country:draft.country,postcode,feeBp:draft.feeBp}};
  } catch {
    return {error:"Could not verify stock and prices. Please try again."};
  }
}
