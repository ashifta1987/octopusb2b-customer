import type { Json } from "@/lib/database.types";
import type { getViewer } from "@/lib/viewer";
import { rpc } from "@/lib/rpc";

/*
 * Wallet reads. BRIEF §3C: my_wallet_summary, my_wallet_balance,
 * my_wallet_credit — all read-only. The wallet is prepayment credit; there is
 * no escrow (BRIEF §6, decided 9 Dec).
 *
 * my_wallet_credit is fully typed. my_wallet_summary returns Json; the reader
 * below only picks out a held/committed figure and a list of statement lines
 * if they are present, and never invents a number. UNCONFIRMED shape.
 */

type Supabase = Awaited<ReturnType<typeof getViewer>>["supabase"];
type Obj = { [k: string]: Json | undefined };

const isObj = (v: Json | undefined): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: Json | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: Json | undefined) => (typeof v === "string" && v.trim() ? v : null);

export type StatementLine = {
  at: string | null;
  ref: string | null;
  detail: string | null;
  inMinor: number | null;
  outMinor: number | null;
  balanceMinor: number | null;
};

export type WalletView = {
  currency: string;
  balanceMinor: number | null;
  availableMinor: number | null;
  creditLimitMinor: number | null;
  heldMinor: number | null;
  lines: StatementLine[];
  /** True when at least one read failed — the page says so calmly. */
  partial: boolean;
};

function firstNum(o: Obj, keys: string[]) {
  for (const k of keys) {
    const n = num(o[k]);
    if (n != null) return n;
  }
  return null;
}

function readSummary(json: Json | null): { heldMinor: number | null; lines: StatementLine[] } {
  if (!isObj(json ?? undefined)) return { heldMinor: null, lines: [] };
  const o = json as Obj;
  const heldMinor = firstNum(o, ["held_minor", "holds_minor", "committed_minor", "held_cents", "holds_cents"]);
  const rawLines = [o.lines, o.entries, o.statement, o.transactions, o.recent].find(Array.isArray) as Json[] | undefined;
  const lines = (rawLines ?? []).filter(isObj).map((l) => {
    const credit = firstNum(l, ["credit_minor", "credit_cents", "in_minor"]);
    const debit = firstNum(l, ["debit_minor", "debit_cents", "out_minor"]);
    const amount = firstNum(l, ["amount_minor", "amount_cents"]);
    return {
      at: str(l.created_at) ?? str(l.at) ?? str(l.date),
      ref: str(l.reference) ?? str(l.ref) ?? str(l.code),
      detail: str(l.memo) ?? str(l.detail) ?? str(l.description),
      inMinor: credit ?? (amount != null && amount > 0 ? amount : null),
      outMinor: debit ?? (amount != null && amount < 0 ? -amount : null),
      balanceMinor: firstNum(l, ["balance_minor", "balance_cents", "running_balance_minor"]),
    };
  });
  return { heldMinor, lines };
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
    availableMinor: c?.available_minor ?? null,
    creditLimitMinor: c?.credit_limit_minor ?? null,
    heldMinor: s.heldMinor,
    lines: s.lines,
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
