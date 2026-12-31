"use server";

import { getViewer } from "@/lib/viewer";
import { savedStore, builderRows } from "@/lib/builder-catalogue";
import { readPublicStore } from "@/lib/hosted-store-server";
import { hostedStoreStatus } from "./hosted-actions";
import { publication, selectionDiff, type Listing } from "@/lib/store-selection";
import { candidate, compareStore, type Difference } from "@/lib/store-review";
import { readDraft, selectedOffers, type Draft } from "@/lib/store-builder";
import { draftKey } from "@/lib/store-agent";

import type { HostedItem } from "@/lib/hosted-store";

type Outcome =
  | {
      ok: true;
      rows: Difference[];
      published: boolean;
      previous: string[];
      removed: Listing[];
      additions: string[];
      repriced: number;
      reordered: boolean;
      filtered: boolean;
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
    const snapshot=publication(saved.published);
    const previous=snapshot.items.map(p=>p.id);
    const diff=selectionDiff(snapshot,draft);
    const filtered=!!live && (live.products.length!==previous.length ||
      live.products.some((p,i)=>p.title!==snapshot.items[i]?.title || p.priceCents!==snapshot.items[i]?.priceCents));
    // The public projection can omit held rows. Never pair such rows by position.
    const labels=new Map([...new Set([...draft.productIds,...previous])].map((id,i)=>[
      id, (i+1)+" · "+(next.products[draft.productIds.indexOf(id)]?.title ?? snapshot.items.find(p=>p.id===id)?.title)
    ]));
    const comparisons=compareStore(live,next,status.handle??undefined,{
      before:filtered?[]:previous.map(id=>labels.get(id)!),
      after:draft.productIds.map(id=>labels.get(id)!)
    });
    return {
      ok: true,
      previous, removed:diff.removed, filtered, reordered:diff.reordered, repriced:diff.changed.length,
      additions:diff.added.map(id=>next.products[draft.productIds.indexOf(id)].title),
      rows:filtered?comparisons.filter(r=>!/^((Product )?\d+ · )/.test(r.label)):comparisons,
      published: !!live,
      revision: saved.revision,
      count: next.products.length,
      checkedAt: new Date().toISOString(),
    };
  } catch {
    return { ok: false, message: "Could not complete this review. Try again." };
  }
}

// Check saved selection and fresh eligibility only. The editor keeps unsaved styling
// and proposed page text in the browser. There is no public preview handle.
export async function shopperProducts(
  input: Draft,
): Promise<{ products: HostedItem[]; checkedAt: string } | { error: string }> {
  try {
    const { user, orgIds, supabase } = await getViewer();
    if (!user || orgIds.length !== 1)
      return { error: "Sign in with one merchant account." };
    const { saved, off } = await savedStore(supabase);
    if (off || saved?.can_edit !== true)
      return { error: "Store editing permission is required." };
    let draft = readDraft(saved.draft);
    let overrides:Record<string,{title?:string;cover?:string}>={};
    let photos:Record<string,string[]>={};
    if(input?.projectRef){
      const {id,revision}=input.projectRef;
      const {listProjects}=await import("../stores/actions");
      const project=(await listProjects())?.find(p=>p.id===id&&p.revision===revision);
      if(!project||project.data.workspace?.archived)return {error:"Reopen the latest version of this store."};
      const current=project.data;
      const ids=current.ids.filter(k=>!current.workspace?.items?.[k]?.hidden);
      if(current.name!==input.name||current.country!==input.country||JSON.stringify(ids)!==JSON.stringify(input.productIds)||ids.some(k=>current.prices[k]!==input.prices[k]))return {error:"Save product and pricing changes before using this tool."};
      overrides=current.workspace?.items??{};
      if(ids.some(id=>overrides[id]?.cover)){
        const rpc=supabase as unknown as {rpc:(n:string,p:object)=>Promise<{data:Record<string,string[]>|null}>};
        photos=(await rpc.rpc("ds_project_tools",{p_ids:ids})).data??{};
      }
      draft={...draft,productIds:ids,prices:current.prices};
    }else if (!input || draftKey(readDraft(input)) !== draftKey(draft))
      return {error:"Wait for your draft to save, then retry. Reload if it changed in another window."};
    const ids = draft.productIds;
    if (ids.length < 1 || ids.length > 20 || new Set(ids).size !== ids.length)
      return { error: "Select 1–20 different products." };
    const rows = await builderRows(supabase, saved, new Set(ids));
    const eligible = new Set(
      rows?.filter((r) => r.status.eligible).map((r) => r.row.product_id),
    );
    const picks = selectedOffers(saved.my_products);
    const products: HostedItem[] = [];
    for (const id of ids) {
      const item = picks.get(id);
      const priceCents = draft.prices[id];
      if (!item || !eligible.has(id) || !priceCents || priceCents > 999999999)
        return {
          error:
            "A selected product needs review. Check My Products, stock, photos and prices before previewing.",
        };
      const category = (item as { category?: unknown }).category;
      products.push({
        index: products.length + 1,
        title: overrides[id]?.title?.trim()||item.title,
        description: item.description,
        category: typeof category === "string" ? category : "",
        image: overrides[id]?.cover&&photos[id]?.includes(overrides[id].cover!)?overrides[id].cover!:item.image,
        priceCents,
        available: true,
      });
    }
    return { products, checkedAt: new Date().toISOString() };
  } catch {
    return { error: "Could not check stock. Please try again." };
  }
}

/** Recheck against merchant-scoped offers, including the initial selection before a first draft exists. */
export async function checkStoreConversation(input: Draft, ids: string[]) {
  return checkSelection(input, ids, true);
}

// A creation proposal can replace the current selection, but only with fresh
// eligible offers belonging to this merchant. Conversation scope stays fixed.
export async function checkStoreProposal(input: Draft, ids: string[]) {
  return checkSelection(input, ids, false);
}

async function checkSelection(input: Draft, ids: string[], fixed: boolean) {
  try {
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 20 ||
      new Set(ids).size !== ids.length
    )
      return null;
    const { user, orgIds, supabase } = await getViewer();
    if (!user || orgIds.length !== 1) return null;
    const { saved, off } = await savedStore(supabase);
    if (off || saved?.can_edit !== true) return null;
    const draft = { ...readDraft(saved.draft) };
    // A first-time builder resolves its market from the selected destination before the first save.
    if (
      !draft.country &&
      !draft.productIds.length &&
      /^[A-Z]{2}$/.test(input.country)
    )
      draft.country = input.country;
    if (
      draftKey(draft) !== draftKey(readDraft(input)) ||
      (fixed && draft.productIds.length &&
        JSON.stringify(ids) !== JSON.stringify(draft.productIds))
    )
      return null;
    const rows = await builderRows(supabase, saved, new Set(ids));
    const picks = selectedOffers(saved.my_products);
    const checked = ids.map((id) => {
      const row = rows?.find(
        (x) => x.row.product_id === id && x.status.eligible,
      )?.row;
      const p = picks.get(id);
      if (!row || !p || row.processing_cents == null) return null;
      return {
        id: p.id,
        title: p.title,
        description: p.description,
        category: row.category ?? "",
        image: p.image,
        minQty: p.minQty,
        goodsCents: p.goods,
        handlingCents: row.processing_cents,
      };
    });
    if (checked.some((p) => !p)) return null;
    return checked;
  } catch {
    return null;
  }
}

