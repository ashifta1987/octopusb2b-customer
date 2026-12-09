import type { Json } from "@/lib/database.types";
import type { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";

/*
 * Wallet reads. BRIEF §3C: my_wallet_summary, my_wallet_balance,
 * my_wallet_credit — all read-only. The wallet is prepayment credit; there is
 * no escrow (BRIEF §6, decided 9 Dec).
 *
 * my_wallet_credit is typed. my_wallet_summary returns Json with exactly four
 * keys, CONFIRMED from the function source (BRIEF §3c/§3d): reference,
 * available_cents, on_hold_cents ("Committed") and pending_transfers_cents.
 * There is no per-hold list.
 *
 * NOTE (GAPS.md): on_hold_cents = wallet_holds (open) PLUS escrow_holds
 * (held, partially_released, disputed). "Committed" therefore includes escrow
 * and must be revisited when the escrow path is retired.
 */

type Supabase = Awaited<ReturnType<typeof getViewer>>["supabase"];
type Obj = { [k: string]: Json | undefined };

const isObj = (v: Json | undefined): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: Json | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export type WalletView = {
  currency: string;
  balanceMinor: number | null;
  availableMinor: number | null;
  creditLimitMinor: number | null;
  /** my_wallet_summary.on_hold_cents — shown as "Committed". */
  heldMinor: number | null;
  /** my_wallet_summary.pending_transfers_cents — top-ups not yet confirmed. */
  pendingTransfersMinor: number | null;
  /** my_wallet_summary.reference — the wallet's payment reference. */
  reference: string | null;
  /** True when at least one read failed — the page says so calmly. */
  partial: boolean;
};

function readSummary(json: Json | null) {
  const o = isObj(json ?? undefined) ? (json as Obj) : {};
  return {
    availableMinor: num(o.available_cents),
    heldMinor: num(o.on_hold_cents),
    pendingTransfersMinor: num(o.pending_transfers_cents),
    reference: typeof o.reference === "string" && o.reference.trim() ? o.reference : null,
  };
}

/** No currency is passed, so the functions use their own default (the platform
 *  currency, as request_topup does). The currency shown comes back from
 *  my_wallet_credit. */
export async function loadWallet(supabase: Supabase): Promise<WalletView> {
  const [credit, balance, summary] = await Promise.all([
    rpc(supabase, "my_wallet_credit", {}),
    rpc(supabase, "my_wallet_balance", {}),
    rpc(supabase, "my_wallet_summary"),
  ]);
  if (credit.error) console.error("[wallet] my_wallet_credit failed:", credit.error.message);
  if (balance.error) console.error("[wallet] my_wallet_balance failed:", balance.error.message);
  if (summary.error) console.error("[wallet] my_wallet_summary failed:", summary.error.message);

  const c = credit.data?.[0];
  const s = readSummary(summary.data);
  return {
    currency: (c?.currency ?? "USD").trim(),
    balanceMinor: c?.balance_minor ?? balance.data ?? null,
    availableMinor: c?.available_minor ?? s.availableMinor,
    creditLimitMinor: c?.credit_limit_minor ?? null,
    heldMinor: s.heldMinor,
    pendingTransfersMinor: s.pendingTransfersMinor,
    reference: s.reference,
    partial: Boolean(credit.error || balance.error || summary.error),
  };
}

/** Orders waiting for a payment: sum of total - paid. Read-only; RLS scopes orders. */
export async function loadDueOnOrders(supabase: Supabase) {
  const { data, error } = await supabase
    .from("orders")
    .select("id, code, status, total_cents, paid_cents, currency")
    .in("status", ["pi_issued", "deposit_pending", "balance_pending"])
    .returns<{ id: string; code: string; status: string; total_cents: number; paid_cents: number; currency: string }[]>();
  if (error) console.error("[wallet] orders due query failed:", error.message);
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
