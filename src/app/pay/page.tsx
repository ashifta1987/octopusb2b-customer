import { Shell } from "@/components/shell/Shell";
import { ButtonLink } from "@/components/catalogue/parts";
import { Breadcrumb } from "@/components/detail";
import { ADVANCE_PERCENT, PAY, WALLET_ORDER_PAYMENT, WALLET_TOP_UP } from "@/lib/payments";

export const dynamic = "force-dynamic";

/**
 * How paying an order works — the one page every other screen points at.
 *
 * STUB while WALLET_ORDER_PAYMENT is false. There is no customer-callable
 * function that charges the wallet for GOODS without creating an escrow hold
 * (GAPS.md, "Blocking: paying for goods from the wallet"):
 * pay_with_protection_wallet creates a hold; pay_service_proforma refuses
 * documents with an order_id; wallet_charge is service-role only. This page
 * calls no function. Build the form when pay_order_from_wallet() exists —
 * the copy here already comes from src/lib/payments.ts, so it will follow.
 */
export default function PayPage() {
  return (
    <Shell>
      <Breadcrumb items={[{ label: "Wallet", href: "/wallet" }, { label: "Paying an order" }]} />
      <h1 className="text-[19px] leading-7 font-bold text-heading">Paying an order</h1>

      <div className="mt-4 flex max-w-[760px] flex-col gap-4">
        <section className="rounded-card border border-line bg-white p-4">
          <h2 className="mb-2 text-[14px] font-[650] text-heading">What happens, in order</h2>
          <ol className="list-decimal space-y-1.5 pl-4 text-[13px] leading-5 text-[#374151]">
            {PAY.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </section>

        {!WALLET_ORDER_PAYMENT && (
          <section className="rounded-card border border-line bg-white p-4">
            <p className="text-[13px] font-semibold text-heading">{PAY.unavailableTitle}</p>
            <p className="mt-1 text-[13px] text-[#6B7280]">
              Nothing is charged from this page and nothing has been charged. The {ADVANCE_PERCENT}% advance and the
              balance are confirmed by Octopus finance and recorded against your invoice, so Invoices is where you
              see what is due and what has been received.
            </p>
            {WALLET_TOP_UP && <p className="mt-2 text-[13px] text-[#6B7280]">{PAY.topUpMeaning}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <ButtonLink href="/invoices" primary>
                See what is due
              </ButtonLink>
              {WALLET_TOP_UP && <ButtonLink href="/wallet/top-up">Top up wallet</ButtonLink>}
              <ButtonLink href="/support/new">Ask finance</ButtonLink>
            </div>
          </section>
        )}
      </div>
    </Shell>
  );
}
