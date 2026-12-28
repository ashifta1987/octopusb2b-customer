"use server";

import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { currentKyc } from "@/lib/current-kyc";
import { savedStore } from "@/lib/builder-catalogue";
import { readDraft, type Draft } from "@/lib/store-builder";
import { draftKey } from "@/lib/store-agent";
import { draftChecks, type AccountResult } from "@/lib/store-payment-review";

// Session-bound reads only. Client values are comparisons, never selectors.
export async function checkPaymentAccount(scope: string, displayed: Draft): Promise<AccountResult> {
  try {
    const {supabase, user, orgIds} = await getViewer();
    if (!user || orgIds.length !== 1 || !orgIds[0] || scope !== user.id + ":" + orgIds[0])
      return {error:"session"};
    const org = orgIds[0];
    const [staff, membership] = await Promise.all([
      rpc(supabase,"is_staff"),
      supabase.from("org_members").select("member_role").eq("user_id",user.id)
        .eq("org_id",org).maybeSingle().returns<{member_role:string}|null>(),
    ]);
    if (staff.error || membership.error || typeof staff.data !== "boolean") return {error:"unavailable"};
    if (staff.data || membership.data?.member_role !== "owner") return {error:"owner"};

    const settings = await rpc(supabase,"ds_settings_page");
    const team = settings.data as {my_role?:string;dropship_status?:string}|null;
    if (settings.error || !team?.my_role || !team.dropship_status) return {error:"unavailable"};
    if (team.my_role !== "owner") return {error:"owner"};
    const [company, {saved,off}] = await Promise.all([
      supabase.from("organizations").select("kyc_status,kyc_valid_until,archived_at")
        .eq("id",org).maybeSingle().returns<{kyc_status:string;kyc_valid_until:string|null;archived_at:string|null}|null>(),
      savedStore(supabase),
    ]);
    if (company.error || !company.data || company.data.archived_at !== null || !saved || off ||
        !Array.isArray(saved.my_products)) return {error:"unavailable"};
    if (saved.can_edit !== true) return {error:"owner"};
    const draft = readDraft(saved.draft);
    if (!displayed || !Number.isSafeInteger(saved.revision) || saved.revision < 1 ||
        draftKey(draft) !== draftKey(readDraft(displayed))) return {error:"draft"};
    const until = company.data.kyc_valid_until;
    if (until !== null && (typeof until !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(until) ||
        new Date(until).toISOString().slice(0,10) !== until)) return {error:"unavailable"};
    return {review:{
      checkedAt:Date.now(), revision:saved.revision,
      companyVerified:currentKyc(company.data) === "verified",
      dropshippingActive:team.dropship_status === "on",
      ...draftChecks(draft,saved.my_products),
    }};
  } catch {
    return {error:"unavailable"};
  }
}
