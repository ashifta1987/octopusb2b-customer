import { Shell } from "@/components/shell/Shell";
import { ButtonLink } from "@/components/catalogue/parts";
import { Card, Muted, Table, formatDate } from "@/components/detail";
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

  const [w, due] = await Promise.all([loadWallet(supabase), loadDueOnOrders(supabase)]);
  const cur = w.currency;
  const dueSame = due.byCurrency.get(cur) ?? 0;
  const dueOther = [...due.byCurrency.entries()].filter(([c]) => c !== cur);
  const shortfall = w.availableMinor != null ? Math.max(0, dueSame - w.availableMinor) : 0;

  return (
    <Shell>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">Wallet</h1>
        <div className="grow" />
        <ButtonLink href="/documents">Download statement</ButtonLink>
        <ButtonLink href="/wallet/top-up" primary>
          Top up
        </ButtonLink>
      </div>

      {w.partial && (
        <p className="mt-3 rounded-card border border-line bg-white px-4 py-3 text-[13px] text-[#6B7280]">
          Part of your wallet could not be loaded just now. Figures shown as “—” will appear when you refresh.
        </p>
      )}

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_320px] gap-4">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="grid grid-cols-3 gap-3">
            <Card>
              <div className="text-[11px] text-[#6B7280]">Available</div>
              <div className="text-[19px] font-bold text-heading tabular-nums">{money(w.availableMinor ?? w.balanceMinor, cur)}</div>
              {w.creditLimitMinor != null && w.creditLimitMinor > 0 && (
                <div className="text-[11px] text-[#6B7280]">
                  Includes a credit line of {money(w.creditLimitMinor, cur)}
                </div>
              )}
            </Card>
            <Card>
              <div className="text-[11px] text-[#6B7280]">Committed</div>
              <div className="text-[19px] font-bold text-heading tabular-nums">{money(w.heldMinor, cur)}</div>
              <div className="text-[11px] text-[#6B7280]">Held against pools and open commitments</div>
            </Card>
            <Card>
              <div className="text-[11px] text-[#6B7280]">Due on orders</div>
              <div className="text-[19px] font-bold text-heading tabular-nums">{due.error ? "—" : money(dueSame, cur)}</div>
              <div className="text-[11px] text-[#6B7280]">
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

          <section>
            <h2 className="mb-2 text-[14px] font-[650] text-heading">Statement</h2>
            {w.lines.length === 0 ? (
              <Muted>
                No statement lines to show yet. Top-ups, holds and payments appear here as they happen; your full
                statement is under Documents.
              </Muted>
            ) : (
              <Table
                caption="Wallet statement, newest first"
                head={[
                  { label: "Date" },
                  { label: "Reference" },
                  { label: "Detail" },
                  { label: "In", align: "right" },
                  { label: "Out", align: "right" },
                  { label: "Balance", align: "right" },
                ]}
              >
                {w.lines.map((l, i) => (
                  <tr key={i}>
                    <td>{formatDate(l.at) ?? "—"}</td>
                    <td className="font-mono text-[12px]">{l.ref ?? "—"}</td>
                    <td>{l.detail ?? "—"}</td>
                    <td className="text-right tabular-nums text-[#166534]">{l.inMinor != null ? money(l.inMinor, cur) : ""}</td>
                    <td className="text-right tabular-nums">{l.outMinor != null ? money(l.outMinor, cur) : ""}</td>
                    <td className="text-right tabular-nums">{l.balanceMinor != null ? money(l.balanceMinor, cur) : "—"}</td>
                  </tr>
                ))}
              </Table>
            )}
          </section>
        </div>

        <div className="flex flex-col gap-4">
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
              Paying an order&apos;s advance or balance from the wallet is not available in the portal yet.
            </p>
            <div className="mt-2">
              <Link href="/pay" className="text-[12px] font-semibold text-primary">
                Why →
              </Link>
            </div>
          </Card>

          <Card title="Refunds">
            <p className="text-[12px] leading-5 text-[#6B7280]">
              A refund goes back to the account the money came from. Ask through Support and finance approves it.
            </p>
            <div className="mt-2">
              <Link href="/support" className="text-[12px] font-semibold text-primary">
                Request a refund
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </Shell>
  );
}
