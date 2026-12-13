import { Shell } from "@/components/shell/Shell";
import { ButtonLink, firstParam, withParams } from "@/components/catalogue/parts";
import { Breadcrumb } from "@/components/detail";

export const dynamic = "force-dynamic";

/**
 * STUB — Payment help. Deliberately not built.
 *
 * There is no customer-callable function that charges the wallet for GOODS
 * without creating an escrow hold (GAPS.md, "Blocking: paying for goods from
 * the wallet"). pay_with_protection_wallet creates a hold; pay_service_proforma
 * refuses documents with an order_id; wallet_charge is service-role only.
 * This page calls no function. Build it when pay_order_from_wallet() exists.
 */
export default async function PayStub({ searchParams }: { searchParams: Promise<{ order?: string | string[] }> }) {
  const order = firstParam((await searchParams).order)?.slice(0,80);
  return (
    <Shell>
      <Breadcrumb items={[{ label: "Wallet", href: "/wallet" }, { label: "Payment help" }]} />
      <h1 className="text-[19px] leading-7 font-bold text-heading">Payment help</h1>
      <div className="mt-4 max-w-[760px] rounded-card border border-line bg-white p-4">
        <p className="text-[13px] font-semibold text-heading">
          Paying an order from your wallet is not available in the portal yet.
        </p>
        <p className="mt-1 text-[13px] text-[#6B7280]">
          Nothing has been charged. A wallet top-up will not pay this order.
          Check your invoice or ask the team for payment instructions.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <ButtonLink href={withParams("/support/new", { topic: "payment", order })} primary>
            Ask about payment
          </ButtonLink>
          <ButtonLink href="/invoices">See invoices</ButtonLink>
        </div>
      </div>
    </Shell>
  );
}
