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

function sampleReturn(value?: string) {
  if (!value || value.length>600) return null;
  const parts=/^(\/dropship-catalogue\/[a-f0-9-]{36}\/sample\/checkout)\?([^#]+)$/i.exec(value);
  if (!parts) return null;
  const params=new URLSearchParams(parts[2]);
  const query=new URLSearchParams();
  for (const key of ["country","variant","qty","postcode","service"]) {
    const v=params.get(key);
    if (v && /^[a-z0-9 -]{1,50}$/i.test(v)) query.set(key,v);
  }
  return parts[1]+"?"+query.toString();
}

export default async function TopupPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const raw = firstParam(sp.amount) ?? "";
  const amount = /^\d{1,9}(?:\.\d{1,2})?$/.test(raw) ? raw : "";
  const back = sampleReturn(firstParam(sp.returnTo) ?? undefined);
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

  const access = orgIds.length===1 && process.env.VERCEL_ENV==="production" ?
    await (supabase as unknown as {
      rpc(name:string,args:{p_ref:null}):Promise<{data:unknown;error:unknown}>
    }).rpc("sample_sandbox_access",{p_ref:null}) : null;
  const demo = access?.data===true && !access.error && (
    <section className="mb-4 rounded-card border border-blue-200 bg-blue-50 p-4 text-sm">
      <h2 className="font-bold text-heading">Airwallex sandbox · US$1 test</h2>
      <p className="my-2">Use a test card in the shared sandbox. Your real wallet balance will stay the same. Vercel sign-in may be required.</p>
      <a className="font-semibold text-primary underline" target="_blank" rel="noreferrer" href="https://octopusb2b-payments-git-feature-airwallex-demo-hk-sanford1.vercel.app/api/airwallex/test?kind=wallet">Open test wallet in a new tab</a>
    </section>
  );
  const {data:enabled,error}=await supabase.rpc("wallet_topup_destination" as never);
  if(error||!enabled)return <Shell><Breadcrumb items={crumbs}/>{demo}<h1 className="font-bold">USD bank transfer unavailable</h1><p>Check company verification and wallet permissions. If both are complete, contact support before sending funds.</p></Shell>;
  const w = await loadWallet(supabase);
  if(w.currency!=="USD"||w.partial)return <Shell><Breadcrumb items={crumbs}/>{demo}<h1 className="font-bold">Wallet details unavailable</h1><p>We could not confirm a single USD wallet. Contact support before sending funds.</p></Shell>;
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
      {demo}
      {back && <div className="mb-3"><ButtonLink href={back}>Return to sample checkout</ButtonLink>
        <p className="mt-2 text-sm">The minimum transfer is US$1. The balance changes after Finance confirms receipt. Review the updated price when you return.</p></div>}
      <p className="mb-3 text-sm">Bank transfers add wallet credit for eligible services. To pay an order, follow the payment instructions on that order.</p>
      <TopupForm
        initialAmount={amount}
        reference={reference}
        availableMinor={w.availableMinor}
        currency={w.currency}
      />
    </Shell>
  );
}
