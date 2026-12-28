"use server";

import { storeOwner } from "@/lib/store-owner.server";
import { savedStore } from "@/lib/builder-catalogue";
import { readDraft, type Draft } from "@/lib/store-builder";
import { draftKey } from "@/lib/store-agent";
import { draftChecks, type AccountResult } from "@/lib/store-payment-review";

// Session-bound reads only. Client values are comparisons, never selectors.
export async function checkPaymentAccount(scope: string, displayed: Draft): Promise<AccountResult> {
  try {
    const access = await storeOwner(scope);
    if (access.error) return {error:access.error};
    const {saved,off} = await savedStore(access.supabase);
    if (!saved || off || !Array.isArray(saved.my_products)) return {error:"unavailable"};
    if (saved.can_edit !== true) return {error:"owner"};
    const draft = readDraft(saved.draft);
    if (!displayed || !Number.isSafeInteger(saved.revision) || saved.revision < 1 ||
        draftKey(draft) !== draftKey(readDraft(displayed))) return {error:"draft"};
    return {review:{
      checkedAt:Date.now(), revision:saved.revision,
      companyVerified:access.companyVerified,
      dropshippingActive:access.dropshippingActive,
      ...draftChecks(draft,saved.my_products),
    }};
  } catch {
    return {error:"unavailable"};
  }
}
