import {Statements} from "./Statements";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink } from "@/components/catalogue/parts";
import { Card } from "@/components/detail";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { money } from "@/lib/status";
import { loadDueOnOrders, loadWallet } from "@/lib/wallet";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function WalletPage() {
  const { supabase, user, orgIds } = await getViewer();

  if (!user || orgIds.length === 0) {
    return (
      <Shell>
        <h1 className="text-[19px] leading-7 font-bold text-heading">Wallet</h1>
        {!user ? <SignInState what="your wallet" /> : <NoCompanyState what="Wallets" />}
      </Shell>
    );
  }

  if(orgIds.length>1)return <Shell>
    <h1 className="mb-3 text-xl font-bold text-heading">Wallet</h1>
    <p className="mb-4 text-sm">Balances are separate for each company. Select a company statement below to view its activity and closing balance.</p>
    <Statements/>
  </Shell>;

  const [w, due] = await Promise.all([loadWallet(supabase), loadDueOnOrders(supabase,orgIds[0])]);
  if(!w.currency)return <Shell><h1 className="text-xl font-bold text-heading">Wallet</h1><p className="my-3" role="alert">Wallet totals are unavailable. Please refresh before adding funds.</p><Statements/></Shell>;
  const cur = w.currency;
  const dueSame = due.byCurrency.get(cur) ?? 0;
  const dueOther = [...due.byCurrency.entries()].filter(([c]) => c !== cur);
  const shortfall = w.availableMinor != null ? Math.max(0, dueSame - w.availableMinor) : 0;

  return (
    <Shell>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">Wallet</h1>
        <div className="grow" />
        <ButtonLink href="#statements">Download statement</ButtonLink>
        <ButtonLink href="/refund">Request a refund</ButtonLink>
        <ButtonLink href="/wallet/top-up" primary>
          Top up
        </ButtonLink>
      </div>

      {w.partial && (
        <p className="mt-3 rounded-card border border-line bg-white px-4 py-3 text-[13px] text-[#6B7280]">
          Part of your wallet could not be loaded just now. Figures shown as “—” will appear when you refresh.
        </p>
      )}

      <div className="mt-4 grid workspace-split gap-4">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <Card className="min-w-0 border-t-[3px] border-t-navy">
              <div className="text-xs text-[#6B7280]">Available</div>
              <div className="text-[19px] font-bold text-heading tabular-nums [overflow-wrap:anywhere]">{money(w.availableMinor ?? w.balanceMinor, cur)}</div>
              {w.creditLimitMinor != null && w.creditLimitMinor > 0 && (
                <div className="text-xs text-[#6B7280]">
                  Includes a credit line of {money(w.creditLimitMinor, cur)}
                </div>
              )}
            </Card>
            <Card className="min-w-0 border-t-[3px] border-t-navy">
              <div className="text-xs text-[#6B7280]">Committed</div>
              <div className="text-[19px] font-bold text-heading tabular-nums [overflow-wrap:anywhere]">{money(w.heldMinor, cur)}</div>
              <div className="text-xs text-[#6B7280]">On hold for pools and open commitments</div>
            </Card>
            <Card className="min-w-0 border-t-[3px] border-t-navy">
              <div className="text-xs text-[#6B7280]">Due on orders</div>
              <div className="text-[19px] font-bold text-heading tabular-nums [overflow-wrap:anywhere]">{due.error ? "—" : money(dueSame, cur)}</div>
              <div className="text-xs text-[#6B7280]">
                {due.error ? "Could not be loaded" : `Across ${due.count} order${due.count === 1 ? "" : "s"}`}
                {dueOther.map(([c, v]) => ` · plus ${money(v, c)}`).join("")}
              </div>
            </Card>
          </div>

          <p className="text-[13px] text-[#6B7280]">
            The wallet is prepayment credit. It pays for orders, samples and pool commitments. It is not an escrow
            account and no third party holds it. It is not withdrawable, except as a refund to the account the money
            came from — never as cash.
          </p>

          <section className="rounded-card border border-line bg-white p-4">
            <h2 className="mb-1 text-[14px] font-[650] text-heading">Statement</h2>
            <p className="text-[12px] text-[#6B7280]">
              {w.pendingTransfersMinor != null && w.pendingTransfersMinor > 0
                ? `${money(w.pendingTransfersMinor, cur)} of top-ups are waiting for finance to confirm receipt. `
                : ""}
              Choose a month and currency below for the transaction history.
            </p>
            <div className="mt-2">
              <Link href="#statements" className="text-[12px] font-semibold text-primary">
                Choose a statement
              </Link>
            </div>
          </section>
        </div>

        <div className="flex flex-col gap-4">
          {w.reference && (
            <Card title="Wallet reference">
              <div className="font-mono text-[13px] font-semibold text-heading">{w.reference}</div>
              <p className="mt-1 text-[12px] text-[#6B7280]">Use this when contacting support. For a bank transfer, use the TU- reference on your top-up request.</p>
            </Card>
          )}

          <Card title="Top up">
            <p className="text-[12px] leading-5 text-[#6B7280]">
              {shortfall > 0
                ? `Orders waiting for payment need ${money(shortfall, cur)} more than your available balance.`
                : "Add credit by bank transfer. It shows here once finance confirms receipt."}
            </p>
            <div className="mt-3">
              <ButtonLink href={shortfall > 0 ? `/wallet/top-up?amount=${(shortfall / 100).toFixed(2)}` : "/wallet/top-up"} primary>
                Top up wallet
              </ButtonLink>
            </div>
          </Card>

          <Card title="Paying an order">
            <p className="text-[12px] leading-5 text-[#6B7280]">
              Review pending orders and request payment instructions from the finance team.
            </p>
            <div className="mt-2">
              <Link href="/pay" className="text-[12px] font-semibold text-primary">
                View payments →
              </Link>
            </div>
          </Card>

          <Card title="Refunds">
            <p className="text-[12px] leading-5 text-[#6B7280]">
              A refund goes back to the account the money came from. Ask through Support and finance approves it.
            </p>
            <div className="mt-2">
              <Link href="/refund" className="text-[12px] font-semibold text-primary">
                Request a refund
              </Link>
            </div>
          </Card>
        </div>
      </div>
      <div className="mt-4"><Statements/></div>
    </Shell>
  );
}
