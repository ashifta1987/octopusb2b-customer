import {getViewer} from "@/lib/viewer";
import {workspace} from "@/lib/customer-workspace";
import {rpc} from "@/lib/rpc";

type Supabase = Awaited<ReturnType<typeof getViewer>>["supabase"];

export type WalletView = {
  currency: string;
  balanceMinor: number | null;
  availableMinor: number | null;
  creditLimitMinor: number | null;
  /** on_hold_cents — shown as "Committed". */
  heldMinor: number | null;
  /** pending_transfers_cents — top-ups not yet confirmed. */
  pendingTransfersMinor: number | null;
  /** reference — the wallet's payment reference. */
  reference: string | null;
  /** True when at least one read failed — the page says so calmly. */
  partial: boolean;
};

/** Display a single company and currency. Other wallets have separate statements. */
export async function loadWallet(supabase: Supabase): Promise<WalletView> {
  const {orgIds}=await getViewer();
  const empty:WalletView={currency:"",balanceMinor:null,availableMinor:null,creditLimitMinor:null,
    heldMinor:null,pendingTransfersMinor:null,reference:null,partial:true};
  if(orgIds.length!==1)return empty;
  const credit=await rpc(supabase,"my_wallet_credit",{});
  const c=credit.data?.[0];
  if(credit.error||!c?.currency)return empty;
  const currency=c.currency.trim();
  const {data,error}=await workspace(supabase,"commitments",{org:orgIds[0],currency});
  return {
    currency,
    balanceMinor: c.balance_minor,
    availableMinor: c.available_minor,
    creditLimitMinor: c.credit_limit_minor,
    heldMinor: data?.on_hold_cents??null,
    pendingTransfersMinor: data?.pending_transfers_cents??null,
    reference: data?.reference??null,
    partial: Boolean(error||!data),
  };
}

/** Orders waiting for a payment: sum of total - paid. Read-only; RLS scopes orders. */
export async function loadDueOnOrders(supabase: Supabase,org:string) {
  type Due={id:string;total_cents:number;paid_cents:number;currency:string};
  const data:Due[]=[];
  let error=false;
  for(let start=0;;start+=250){
    const page=await supabase.from("orders").select("id,total_cents,paid_cents,currency")
      .eq("org_id",org).in("status",["pi_issued","deposit_pending","balance_pending"])
      .order("id").range(start,start+249).returns<Due[]>();
    if(page.error||!page.data){error=true;data.length=0;break}
    data.push(...page.data);
    if(page.data.length<250)break;
  }
  const open = (data ?? []).filter((o) => o.total_cents - o.paid_cents > 0);
  return {
    count: open.length,
    // Per currency, so mixed currencies are never added together.
    byCurrency: open.reduce<Map<string, number>>((m, o) => {
      const cur = o.currency.trim();
      return m.set(cur, (m.get(cur) ?? 0) + (o.total_cents - o.paid_cents));
    }, new Map()),
    error: Boolean(error),
  };
}
