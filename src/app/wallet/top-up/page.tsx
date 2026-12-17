import SandboxPayments from "./SandboxPayments";
import { randomBytes } from "node:crypto";
import { Shell } from "@/components/shell/Shell";
import { ButtonLink, firstParam } from "@/components/catalogue/parts";
import { Breadcrumb } from "@/components/detail";
import { WalletAccess } from "@/app/wallet/access";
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
        <WalletAccess />
      </Shell>
    );
  }

  const sandbox = process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "feature/airwallex-wallet-preview" && process.env.NEXT_PUBLIC_SUPABASE_URL?.startsWith("https://ydbxqrizjxpduqbgnwxg.supabase.co") ? <SandboxPayments/> : null;
  const {data:enabled,error}=await supabase.rpc("wallet_topup_destination" as never);
  if(error||!enabled)return <Shell><Breadcrumb items={crumbs}/>{sandbox}<h1 className="font-bold">USD bank transfer unavailable</h1><p>Check company verification and wallet permissions. If both are complete, contact support before sending funds.</p></Shell>;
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
      {sandbox}
      <TopupForm
        initialAmount={amount}
        reference={reference}
        availableMinor={w.balanceMinor}
        currency={w.currency}
      />
    </Shell>
  );
}
