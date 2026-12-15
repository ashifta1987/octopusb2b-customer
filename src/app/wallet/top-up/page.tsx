import { randomBytes } from "node:crypto";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb } from "@/components/detail";
import { NoCompanyState, SignInState } from "@/components/states";
import { getViewer } from "@/lib/viewer";
import { loadWallet } from "@/lib/wallet";
import { TopupForm } from "./client";

export const dynamic = "force-dynamic";

type Search = { [key: string]: string | string[] | undefined };

export default async function TopupPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const amount = (firstParam(sp.amount) ?? "").replace(/[^\d.]/g, "");
  const { supabase, user, orgIds } = await getViewer();
  const crumbs = [{ label: "Wallet", href: "/wallet" }, { label: "Top up" }];

  if (!user || orgIds.length === 0) {
    return (
      <Shell>
        <Breadcrumb items={crumbs} />
        <h1 className="text-[19px] leading-7 font-bold text-heading">Top up wallet</h1>
        {!user ? <SignInState what="your wallet" /> : <NoCompanyState what="Wallets" />}
      </Shell>
    );
  }

  const {data:enabled,error}=await supabase.rpc("wallet_topup_destination" as never);
  if(error||!enabled)return <Shell><Breadcrumb items={crumbs}/><h1 className="font-bold">USD bank transfer unavailable</h1><p>Check company verification and wallet permissions. If both are complete, contact support before sending funds.</p></Shell>;
  const w = await loadWallet(supabase);
  // A short reference the customer writes on their bank transfer.
  const reference = `TU-${randomBytes(10).toString("hex").toUpperCase()}`;

  return (
    <Shell>
      <Breadcrumb items={crumbs} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-[19px] leading-7 font-bold text-heading">Top up wallet</h1>
        <div className="grow" />
        <ButtonLink href="/wallet">Back to wallet</ButtonLink>
      </div>
      {process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "feature/airwallex-wallet-preview" && (
        <section aria-label="Airwallex sandbox" className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-card border border-line bg-white p-5">
          <div>
            <h2 className="font-bold text-heading">Test wallet credit or a monthly plan</h2>
            <p className="mt-1 text-sm">Each USD 1 test uses a shared sandbox company. Your own wallet and plan stay unchanged.</p>
          </div>
          <a href="https://octopusb2b-payments-git-feature-airwallex-demo-hk-sanford1.vercel.app/api/airwallex/test"
            className="rounded-lg bg-navy px-4 py-3 text-sm font-semibold text-white" target="_blank" rel="noopener noreferrer">
            Choose a test payment
          </a>
        </section>
      )}
      <TopupForm
        initialAmount={amount}
        reference={reference}
        availableMinor={w.balanceMinor}
        currency={w.currency}
      />
    </Shell>
  );
}
