import { cache } from "react";
import { getViewer } from "@/lib/viewer";
import { orderStatus, quoteStatus, rfqStatus } from "@/lib/status";
import { rpc } from "@/lib/rpc";
import { QUOTE_COLUMNS, RFQ_COLUMNS, type QuoteRow, type RfqRow } from "@/lib/types";

/**
 * The numbers on the sidebar badges.
 *
 * The audit of 9 Dec found the sidebar showing "4 requests" and "3 quotes"
 * while both lists were empty: the badges were literals in nav.ts. They now
 * come from the same org-scoped tables the lists read, through the same
 * status helpers, so a badge cannot disagree with the list behind it.
 *
 * Each badge means one thing: how many rows are waiting on **you**. That is
 * the "Needs you" tab on Requests and the "Awaiting you" tab on Quotes, so
 * the number is checkable on the page it points at.
 *
 * `null` means "not known" — signed out, no account yet, or the read failed.
 * A null badge is not drawn, rather than drawn as a zero that might be wrong.
 */
export type NavCounts = { requests: number | null; quotes: number | null };

const NONE: NavCounts = { requests: null, quotes: null };

export const getNavCounts = cache(async (): Promise<NavCounts> => {
  const { supabase, user, orgIds } = await getViewer();
  if (!user || orgIds.length === 0) return NONE;

  const [rfqs, quotes] = await Promise.all([
    supabase.from("rfqs").select(RFQ_COLUMNS).limit(200).returns<RfqRow[]>(),
    supabase.from("quotes").select(QUOTE_COLUMNS).limit(300).returns<QuoteRow[]>(),
  ]);
  if (rfqs.error) console.error("[counts] rfqs failed:", rfqs.error.message);
  if (quotes.error) console.error("[counts] quotes failed:", quotes.error.message);

  return {
    requests: rfqs.error ? null : (rfqs.data ?? []).filter((r) => rfqStatus(r.status).who === "You").length,
    quotes: quotes.error
      ? null
      : (quotes.data ?? []).filter((q) => quoteStatus(q.status, q.valid_until).group === "awaiting").length,
  };
});

/**
 * The dashboard's "what needs you" figures, from the same org-scoped tables
 * the lists read. Every number here is clickable through to the tab that
 * shows exactly those rows.
 */
export type BuyerSnapshot = {
  signedIn: boolean;
  hasAccount: boolean;
  requests: number | null;
  quotes: number | null;
  awaitingPayment: number | null;
  inTransit: number | null;
};

export const getBuyerSnapshot = cache(async (): Promise<BuyerSnapshot> => {
  const { supabase, user, orgIds } = await getViewer();
  const base = {
    signedIn: Boolean(user),
    hasAccount: Boolean(user) && orgIds.length > 0,
    awaitingPayment: null as number | null,
    inTransit: null as number | null,
  };
  if (!user || orgIds.length === 0) return { ...base, requests: null, quotes: null };

  const [nav, orders] = await Promise.all([
    getNavCounts(),
    supabase.from("orders").select("status").limit(300).returns<{ status: string }[]>(),
  ]);
  if (orders.error) console.error("[counts] orders failed:", orders.error.message);

  const groups = orders.error ? null : (orders.data ?? []).map((o) => orderStatus(o.status).group);
  return {
    ...base,
    requests: nav.requests,
    quotes: nav.quotes,
    awaitingPayment: groups ? groups.filter((g) => g === "awaiting_payment").length : null,
    inTransit: groups ? groups.filter((g) => g === "in_transit").length : null,
  };
});

/**
 * How many dropship products are in stock for the first destination the
 * backend serves. The dashboard showed a hard-coded dash here while the
 * catalogue listed products (audit, 9 Dec). `get_dropship_catalogue` refuses
 * the anon role, so this is null when signed out — the card says so rather
 * than showing a figure that is not zero.
 */
export const getDropshipCount = cache(async (): Promise<number | null> => {
  const { supabase, user, orgIds } = await getViewer();
  if (!user || orgIds.length === 0) return null;

  const { data: countries, error: cErr } = await rpc(supabase, "get_dropship_countries");
  if (cErr) {
    console.error("[counts] get_dropship_countries failed:", cErr.message);
    return null;
  }
  const country = (countries ?? []).find((c) => c.has_active_routes)?.country;
  if (!country) return 0;

  const { data, error } = await rpc(supabase, "get_dropship_catalogue", { p_country: country, p_page: 1 });
  if (error) {
    console.error("[counts] get_dropship_catalogue failed:", error.message);
    return null;
  }
  return data?.[0]?.total_count ?? 0;
});
