import { Shell } from "@/components/shell/Shell";
import { ButtonLink, Chip } from "@/components/catalogue/parts";
import { Breadcrumb, Card, KV, PageHead, TwoCol } from "@/components/detail";
import { gateState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { money } from "@/lib/status";
import { loadWallet } from "@/lib/wallet";
import Link from "next/link";

export const dynamic = "force-dynamic";

/**
 * Close account — STUB. There is no close-account function (GAPS #1). The page
 * shows what would need settling, read-only, and the close button is disabled.
 * Record-retention periods from the design are not shown: nothing backs them.
 */
export default async function CloseAccountPage() {
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "Settings", href: "/settings" }, { label: "Close account" }];
  const gate = gateState(user, orgIds, "account settings", "Accounts");
  if (gate)
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <PageHead title="Close your account" />
        {gate}
      </Shell>
    );

  const [w, orders, pledges] = await Promise.all([
    loadWallet(supabase),
    supabase.from("orders").select("id", { count: "exact", head: true }).not("status", "in", "(delivered,closed)"),
    supabase.from("pool_pledges").select("id", { count: "exact", head: true }).in("status", ["pending", "paid", "confirmed"]),
  ]);
  const balance = w.availableMinor ?? w.balanceMinor;
  const items: { title: string; ok: boolean | null; detail: string; href: string; cta: string }[] = [
    {
      title: "Wallet balance refunded",
      ok: balance == null ? null : balance <= 0,
      detail: balance == null ? "Could not be checked" : `Balance ${money(balance, w.currency)}`,
      href: "/support/new?topic=refund",
      cta: "Ask for a refund",
    },
    {
      title: "No open orders",
      ok: orders.error ? null : (orders.count ?? 0) === 0,
      detail: orders.error ? "Could not be checked" : `${orders.count ?? 0} open`,
      href: "/orders",
      cta: "See orders",
    },
    {
      title: "No pool commitments",
      ok: pledges.error ? null : (pledges.count ?? 0) === 0,
      detail: pledges.error ? "Could not be checked" : `${pledges.count ?? 0} active`,
      href: "/pools?tab=joined",
      cta: "See pools",
    },
  ];

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <PageHead title="Close your account" chips={<Chip tone="red">Permanent</Chip>} actions={<ButtonLink href="/settings">Back to settings</ButtonLink>} />
      <TwoCol
        aside={
          <>
            <Card title="Your money">
              <KV rows={[["Wallet balance", money(balance, w.currency)]]} />
              <p className="mt-2 text-[12px] text-[#6B7280]">A refund goes back to the account the money came from. Ask for it before you close.</p>
            </Card>
            <Card title="Or just go quiet">
              <p className="text-[12px] text-[#6B7280]">An account you stop using stays reachable, with your documents.</p>
            </Card>
          </>
        }
      >
        <Card title="Before you can close">
          <ul className="divide-y divide-[#EEF0F4]">
            {items.map((i) => (
              <li key={i.title} className="flex items-center gap-3 py-2.5 text-[13px]">
                <Chip tone={i.ok === null ? "grey" : i.ok ? "green" : "amber"}>{i.ok === null ? "Unknown" : i.ok ? "Done" : "Outstanding"}</Chip>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-heading">{i.title}</div>
                  <div className="text-[12px] text-[#6B7280]">{i.detail}</div>
                </div>
                {!i.ok && (
                  <Link href={i.href} className="text-[12px] font-semibold text-primary">
                    {i.cta}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Close the account">
          <p className="text-[13px] text-[#374151]">
            Closing an account online is not available yet. To close it, ask Support and we will confirm what happens to your
            records first.
          </p>
          <div className="mt-3 flex gap-2">
            {/* STUB: no close-account function (GAPS #1). */}
            <button disabled className="inline-flex h-9 items-center rounded-button bg-[#E0263C]/40 px-[13px] text-[13px] font-semibold text-white">
              Close the account
            </button>
            <ButtonLink href="/support/new?topic=close">Ask Support</ButtonLink>
          </div>
        </Card>
      </TwoCol>
    </Shell>
  );
}
