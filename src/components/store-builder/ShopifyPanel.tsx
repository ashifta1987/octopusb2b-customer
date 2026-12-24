"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { reviewShopify, sendToShopify, type ShopReview, type ShopSent } from "@/app/dropship/store-builder/actions";
import { Card } from "@/components/detail";
import { buttonClass } from "@/components/catalogue/parts";
import { type StoreProduct } from "@/lib/store-builder";
import { shopMoney } from "@/lib/store-shopify";

const primary = buttonClass.primary + " min-h-11 disabled:cursor-not-allowed disabled:opacity-50";
const secondary = buttonClass.secondary + " min-h-11";
const HELP: Record<Exclude<ShopReview["state"], "ready" | "failed">, [text: string, href: string, label: string]> = {
  none: ["Connect your Shopify store to Octopus first.", "/integrations", "Connect Shopify"],
  several: ["You have more than one connected store. Send products from the Octopus Dropship app in Shopify.", "/integrations", "See your stores"],
  other: ["Your connected store is not a Shopify store.", "/integrations", "See your stores"],
  unverified: ["Verify your company before sending products to Shopify.", "/verification", "Verify company"],
  "no-rate": ["There is no exchange rate for your store's currency yet.", "/support/new?topic=channel", "Contact support"],
};

/** Sends the saved products to the merchant's connected Shopify store as drafts. */
export function ShopifyPanel({ products, countryLabel, flush }: { products: StoreProduct[]; countryLabel: string; flush: () => Promise<boolean> }) {
  const [review, setReview] = useState<ShopReview | null>(null);
  const [sent, setSent] = useState<ShopSent | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const key = useRef("");
  const ids = products.map(p => p.id).join();
  const save = useRef(flush);
  useEffect(() => { save.current = flush; });
  useEffect(() => {
    let live = true;
    // The prices are read from the saved store, so the latest edit has to be saved first.
    save.current().then(ok => ok ? reviewShopify(ids.split(",")) : { state: "failed" as const }).catch(() => ({ state: "failed" as const }))
      .then(r => { if (live) { key.current = crypto.randomUUID(); setReview(r); } });
    return () => { live = false; };
  }, [ids, attempt]);
  const again = () => { setReview(null); setSent(null); setAttempt(n => n + 1); };
  const title = (id: string) => products.find(p => p.id === id)?.title ?? "Product";

  if (!review) return <Card title="Sell on Shopify"><p role="status" className="text-sm">Checking your Shopify store…</p></Card>;
  if (review.state === "failed") return <Card title="Sell on Shopify"><p role="alert" className="mb-3 text-sm">Your Shopify store could not be checked.</p><button type="button" className={primary} onClick={again}>Try again</button></Card>;
  if (review.state !== "ready") {
    const [text, href, label] = HELP[review.state];
    return <Card title="Sell on Shopify"><p className="mb-3 text-sm">{text}</p><Link href={href} className={primary + " inline-flex items-center"}>{label}</Link></Card>;
  }

  const fresh = review.items.filter(i => !i.linked);
  const send = async () => {
    setBusy(true);
    const r = await sendToShopify({ shop: review.shop, currency: review.currency, items: review.items }, key.current)
      .catch(() => ({ ok: false as const, message: "The connection dropped. Try again. Nothing is sent twice." }));
    setBusy(false); setSent(r);
  };
  return <Card title="Sell on Shopify"><div className="flex flex-col gap-4 text-sm">
    <p>Your store: <strong className="[overflow-wrap:anywhere]">{review.shop}</strong></p>
    <ul className="divide-y divide-line border-y border-line">{review.items.map(i => <li key={i.id} className="flex items-center gap-3 py-3">
      <span className="min-w-0 flex-1">{title(i.id)}</span>
      <span className="shrink-0 tabular-nums">{i.linked ? "Already in Shopify" : shopMoney(i.priceMinor, review.currency, review.exponent)}</span></li>)}</ul>
    <p>Prices include delivery to {countryLabel}. In Shopify, set shipping to free and sell to {countryLabel} only.</p>
    {sent?.ok ? <>
      <div role="status" className="flex flex-col gap-2">
        {sent.queued.length > 0 && <p><strong>{sent.queued.length === 1 ? "1 product is" : sent.queued.length + " products are"} waiting to go to Shopify as {sent.queued.length === 1 ? "a draft" : "drafts"}.</strong> Shoppers cannot see {sent.queued.length === 1 ? "it" : "them"} until you publish in Shopify. This can take up to a day.</p>}
        {sent.blocked.map(b => <p key={b.id} className="text-red-800"><strong>{title(b.id)}</strong> was not sent. {b.reason}</p>)}
      </div>
      <div className="flex flex-wrap gap-2">
        <a href={review.adminUrl} target="_blank" rel="noopener noreferrer" className={primary + " inline-flex items-center"}>Open Shopify</a>
        <Link href="/dropship/pushed?tab=linked" className={secondary + " inline-flex items-center"}>Check progress</Link>
      </div>
    </> : fresh.length > 0 ? <>
      {sent && <p role="alert" className="rounded-card border border-red-300 bg-red-50 p-3">{sent.message}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" data-kyc="listing" className={primary} disabled={busy} onClick={() => void send()}>{busy ? "Sending…" : "Send " + fresh.length + (fresh.length === 1 ? " product as a draft" : " products as drafts")}</button>
        {sent && <button type="button" className={secondary} disabled={busy} onClick={again}>Check again</button>}
      </div>
    </> : <a href={review.adminUrl} target="_blank" rel="noopener noreferrer" className={primary + " inline-flex items-center self-start"}>Open Shopify</a>}
  </div></Card>;
}
