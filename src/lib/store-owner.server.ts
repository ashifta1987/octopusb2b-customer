import { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";
import { currentKyc } from "@/lib/current-kyc";

// A client scope can invalidate a request, never choose its organisation.
// Only use inside a server action. Do not return the client or team record.
export async function storeOwner(scope: string) {
    const {supabase, user, orgIds} = await getViewer();
    if (!user || orgIds.length !== 1 || !orgIds[0] || scope !== user.id + ":" + orgIds[0])
      return {error:"session"} as const;
    const org = orgIds[0];
    const [staff, membership] = await Promise.all([
      rpc(supabase,"is_staff"),
      supabase.from("org_members").select("member_role").eq("user_id",user.id)
        .eq("org_id",org).maybeSingle().returns<{member_role:string}|null>(),
    ]);
    if (staff.error || membership.error || typeof staff.data !== "boolean") return {error:"unavailable"} as const;
    if (staff.data || membership.data?.member_role !== "owner") return {error:"owner"} as const;

    const settings = await rpc(supabase,"ds_settings_page");
    const team = settings.data as {my_role?:string;dropship_status?:string}|null;
    if (settings.error || !team?.my_role || !team.dropship_status) return {error:"unavailable"} as const;
    if (team.my_role !== "owner") return {error:"owner"} as const;
    const company = await supabase.from("organizations").select("kyc_status,kyc_valid_until,archived_at")
      .eq("id",org).maybeSingle().returns<{kyc_status:string;kyc_valid_until:string|null;archived_at:string|null}|null>();
    if (company.error || !company.data || company.data.archived_at !== null) return {error:"unavailable"} as const;
    const until = company.data.kyc_valid_until;
    if (until !== null && (typeof until !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(until) ||
        !Number.isFinite(Date.parse(until)) || new Date(until).toISOString().slice(0,10) !== until))
      return {error:"unavailable"} as const;
    return {supabase,org,companyVerified:currentKyc(company.data) === "verified",
      dropshippingActive:team.dropship_status === "on"} as const;
}
