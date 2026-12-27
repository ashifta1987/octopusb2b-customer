import {headers} from "next/headers";
import {rehearsalEnabled} from "@/lib/zayad-preview";
import {cache} from "react";
import {productLists} from "@/lib/product-lists";
import {SelectionProvider} from "@/components/catalogue/Selection";
import { currentKyc } from "@/lib/current-kyc";
import { rpc } from "@/lib/rpc";
import { VerificationContent } from "./VerificationContent";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { getViewer } from "@/lib/viewer";

type AccountBadge = { label: "Staff ID" | "Supplier ID" | "Customer ID"; code: string };

async function accountBadge(
  supabase: Awaited<ReturnType<typeof getViewer>>["supabase"],
  userId: string,
  isStaff: boolean | null | undefined,
  orgCount: number,
  buyerCode?: string | null,
): Promise<AccountBadge | null> {
  if (isStaff) {
    // The HR RPC postdates the generated types. Only pass the caller's own code to the header.
    const hr = supabase as unknown as {
      rpc(name: "hr_v1_work", args: { p_action: "read" }): PromiseLike<{
        data: { self?: { code?: string } | null } | null;
      }>;
    };
    const { data } = await hr.rpc("hr_v1_work", { p_action: "read" });
    const code = data?.self?.code?.trim();
    return code ? { label: "Staff ID", code } : null;
  }
  if (isStaff !== false || orgCount > 1) return null;
  if (orgCount === 1 && buyerCode?.trim()) {
    return { label: "Customer ID", code: buyerCode.trim() };
  }
  const { data } = await supabase.from("suppliers").select("code")
    .eq("user_id", userId).is("archived_at", null).maybeSingle().returns<{ code: string } | null>();
  const code = data?.code?.trim();
  return code ? { label: "Supplier ID", code } : null;
}

// Only share work within this render, never across accounts or requests.
export const loadShell = cache(async () => {
  // Shares the request's single auth call with getViewer().
  const {user,orgIds,supabase} = await getViewer();
  const [membership, staff, company, selections] = await Promise.all([
    user && orgIds.length === 1 ? supabase.from("org_members").select("member_role").eq("user_id",user.id).eq("org_id",orgIds[0]).maybeSingle().returns<{member_role:string}|null>() : null,
    user ? rpc(supabase, "is_staff") : null,
    user && orgIds.length === 1 ? supabase.from("organizations").select("buyer_code,account_type,kyc_status,kyc_valid_until,archived_at").eq("id",orgIds[0]).maybeSingle().returns<{buyer_code:string|null;account_type:string|null;kyc_status:string;kyc_valid_until:string|null;archived_at:string|null}|null>() : null,
    user ? productLists(supabase).catch(()=>null) : null,
  ]);
  const badge = user
    ? await accountBadge(supabase, user.id, staff?.data, orgIds.length, company?.data?.buyer_code).catch(() => null)
    : null;
  const status = !user || staff?.data ? null : orgIds.length === 0 ? "setup" :
    orgIds.length > 1 ? "multiple" : currentKyc(company?.data);

  const personal = company?.data?.account_type === "individual" && (status === "not_started" || status === "submitted");
  return {user,orgIds,membership,badge,status,selections,personal};
});

// Begin header reads alongside page-specific queries. The Shell awaits the
// same React-cached promise and reports any failure through the page boundary.
export function preloadShell() {
  void loadShell().catch(() => {});
}

export async function Shell({ children, signInHref, compactMobile }: { children: React.ReactNode; signInHref?: string; compactMobile?: boolean }) {
  const {user,orgIds,membership,badge,status,selections,personal} = await loadShell();
  const sandboxOrders = badge?.code === "BUYER-11615" && status === "verified" &&
    membership?.data?.member_role === "owner" && rehearsalEnabled(process.env,(await headers()).get("host"));
  return (
    <div className="relative flex min-h-screen">
      <Sidebar sandboxOrders={sandboxOrders} key={user ? "member" : "guest"} signedIn={Boolean(user)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar compactMobile={compactMobile ?? true} uid={user?.id} badge={badge}
          role={membership?.data?.member_role?.replaceAll("_"," ") ?? (orgIds.length>1 ? "Multiple companies" : undefined)}
          signInHref={signInHref}
          email={user?.email}
          // Google returns the picture on the identity; Supabase keeps it in
          // user_metadata. The key differs by provider, so both are tried.
          avatar={
            (user?.user_metadata?.avatar_url as string | undefined) ??
            (user?.user_metadata?.picture as string | undefined) ??
            null
          }
          name={(user?.user_metadata?.full_name as string | undefined) ?? null}
        />
        <SelectionProvider initial={selections?.data??null} scope={user ? user.id+"."+[...orgIds].sort().join(".") : ""} key={user?.id+":"+orgIds.join(".")}>
        <VerificationContent personal={personal} status={status} owner={membership?.data?.member_role === "owner"}>{children}</VerificationContent>
        </SelectionProvider>
      </div>
    </div>
  );
}
