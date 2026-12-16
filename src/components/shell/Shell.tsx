import { currentKyc } from "@/lib/current-kyc";
import { rpc } from "@/lib/rpc";
import { VerificationContent } from "./VerificationContent";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { TabStrip } from "./TabStrip";
import { getViewer } from "@/lib/viewer";

export async function Shell({ children, signInHref }: { children: React.ReactNode; signInHref?: string }) {
  // Shares the request's single auth call with getViewer().
  const {user,orgIds,supabase} = await getViewer();
  const [membership, staff, company] = await Promise.all([
    user && orgIds.length === 1 ? supabase.from("org_members").select("member_role").eq("user_id",user.id).eq("org_id",orgIds[0]).maybeSingle().returns<{member_role:string}|null>() : null,
    user ? rpc(supabase, "is_staff") : null,
    user && orgIds.length === 1 ? supabase.from("organizations").select("kyc_status,kyc_valid_until,archived_at").eq("id",orgIds[0]).maybeSingle().returns<{kyc_status:string;kyc_valid_until:string|null;archived_at:string|null}|null>() : null,
  ]);
  const status = !user || staff?.data ? null : orgIds.length === 0 ? "setup" :
    orgIds.length > 1 ? "multiple" : currentKyc(company?.data);

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar uid={user?.id}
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
        <TabStrip />
        <VerificationContent status={status} owner={membership?.data?.member_role === "owner"}>{children}</VerificationContent>
      </div>
    </div>
  );
}
