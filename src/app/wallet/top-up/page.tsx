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
  if(w.currency!=="USD"||w.partial)return <Shell><Breadcrumb items={crumbs}/><h1 className="font-bold">Wallet details unavailable</h1><p>We could not confirm a single USD wallet. Contact support before sending funds.</p></Shell>;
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
      <TopupForm
        initialAmount={amount}
        reference={reference}
        availableMinor={w.balanceMinor}
        currency={w.currency}
      />
    </Shell>
  );
}
