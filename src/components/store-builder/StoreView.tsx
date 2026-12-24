"use client";

import { useState, type CSSProperties } from "react";
import { Photo } from "@/components/catalogue/Photo";
import { usd } from "@/lib/dropship";
import { THEMES, type PublicStore } from "@/lib/store-builder";

const BTN = "inline-flex min-h-[46px] items-center justify-center rounded-full bg-(--k) px-6 text-[15px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-55";
const ROUND = "h-11 w-11 rounded-full bg-white text-[18px]";

/** The shop as a shopper sees it. Reads the public snapshot only. `compact` is the small preview in the builder. */
export function StoreView({ store, countryLabel, compact = false }: { store: PublicStore; countryLabel: string; compact?: boolean }) {
  const theme = THEMES[store.theme];
  const [openId, setOpenId] = useState<string | null>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [showCart, setShowCart] = useState(false);
  const open = store.products.find(p => p.id === openId);
  const lines = store.products.filter(p => cart[p.id]);
  const count = lines.reduce((n, p) => n + cart[p.id], 0);
  const setQty = (id: string, qty: number, min: number) => setCart(c => ({ ...c, [id]: qty < min ? 0 : Math.min(qty, 99) }));
  const go = (id: string | null) => { setOpenId(id); setShowCart(false); };
  const pad = compact ? "px-5" : "px-5 md:px-12";
  const Title = compact ? "h3" : "h1";
  const photo = "grid place-items-center overflow-hidden rounded-[18px] bg-white [&_img]:h-full [&_img]:w-full [&_img]:object-contain";

  return (
    <div data-testid="store-view" style={{ "--a": theme.accent, "--k": theme.ink } as CSSProperties} className={"bg-(--a) text-(--k) " + (compact ? "" : "flex min-h-screen flex-col")}>
      <div className={"flex items-center justify-between gap-4 py-4 " + pad}>
        <button type="button" onClick={() => go(null)} className="min-h-11 min-w-0 text-start text-[22px] font-extrabold tracking-[-0.02em]">{store.name || "Your store"}</button>
        <button type="button" aria-expanded={showCart} onClick={() => setShowCart(s => !s)} className="min-h-11 shrink-0 rounded-full border-2 border-(--k) px-4 text-[15px] font-bold">Cart ({count})</button>
      </div>

      {showCart ? (
        <section aria-label="Your cart" className={"mx-auto w-full max-w-[720px] pb-16 " + pad}>
          <h2 className="my-4 text-[28px] font-extrabold">Your cart</h2>
          {!lines.length ? <p>Your cart is empty.</p> : <>
            <ul>{lines.map(p => (
              <li key={p.id} className="flex flex-wrap items-center gap-4 border-b border-(--k)/25 py-4">
                <span className={photo + " h-[72px] w-[72px]"}><Photo src={p.image ?? ""} alt="" /></span>
                <strong className="min-w-[140px] flex-1">{p.title}</strong>
                <span className="flex items-center gap-1">
                  <button type="button" className={ROUND} aria-label={(cart[p.id] - 1 < p.minQty ? "Remove " : "One fewer ") + p.title} onClick={() => setQty(p.id, cart[p.id] - 1, p.minQty)}>−</button>
                  <span className="w-8 text-center tabular-nums">{cart[p.id]}</span>
                  <button type="button" className={ROUND} aria-label={"One more " + p.title} onClick={() => setQty(p.id, cart[p.id] + 1, p.minQty)}>+</button>
                </span>
                <strong className="tabular-nums">{usd(cart[p.id] * p.priceCents)}</strong>
              </li>
            ))}</ul>
            <p className="my-4 flex justify-between text-[20px] font-extrabold"><span>Total</span><span data-testid="store-total">{usd(lines.reduce((n, p) => n + cart[p.id] * p.priceCents, 0))}</span></p>
            <button type="button" disabled className={BTN + " w-full"}>Checkout</button>
            <p className="mt-2 text-[14px]">Checkout isn&apos;t open yet.</p>
          </>}
        </section>
      ) : open ? (
        <section aria-label={open.title} className={"mx-auto w-full max-w-[1100px] pb-16 " + pad}>
          <button type="button" onClick={() => go(null)} className="min-h-11 text-[15px] font-bold underline">All products</button>
          <div className={"mt-3 grid gap-8 " + (compact ? "" : "md:grid-cols-2")}>
            <span className={photo + " aspect-square w-full"}><Photo hero src={open.image ?? ""} alt={open.title} /></span>
            <div>
              <h2 className="text-[30px] leading-[1.15] font-extrabold">{open.title}</h2>
              <p className="my-3 text-[24px] font-bold tabular-nums">{usd(open.priceCents)}</p>
              <p className="leading-[1.6]">{open.description}</p>
              {open.minQty > 1 && <p className="mt-3 text-[14px]">Sold in quantities of {open.minQty} or more.</p>}
              <button type="button" className={BTN + " mt-5"} onClick={() => { setQty(open.id, Math.max((cart[open.id] ?? 0) + 1, open.minQty), open.minQty); setShowCart(true); }}>Add to cart</button>
            </div>
          </div>
        </section>
      ) : <>
        <div className={pad + (compact ? " pt-4 pb-8" : " pt-8 pb-12 md:pt-16 md:pb-20")}>
          <Title className={"max-w-[16ch] leading-[1.02] font-extrabold tracking-[-0.03em] text-balance " + (compact ? "text-[34px]" : "text-[clamp(40px,7vw,88px)]")}>{store.headline || store.name || "Your store"}</Title>
          <p className="mt-4">Delivery to {countryLabel}</p>
        </div>
        <ul className={"grid gap-x-5 gap-y-8 pb-14 " + pad + (compact ? " grid-cols-2" : " grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4")}>
          {store.products.map(p => (
            <li key={p.id}>
              <button type="button" onClick={() => go(p.id)} className="block w-full text-start">
                <span className={photo + " aspect-square w-full"}><Photo src={p.image ?? ""} alt="" /></span>
                <span className="mt-3 block text-[16px] leading-[1.35] font-bold">{p.title}</span>
                <span className="mt-1 block tabular-nums">{usd(p.priceCents)}</span>
              </button>
            </li>
          ))}
        </ul>
      </>}

      {(store.returns || store.email) && (
        <div className={"mt-auto bg-(--k) py-8 text-[14px] leading-[1.6] text-white " + pad}>
          {store.returns && <p className="max-w-[65ch] whitespace-pre-line"><strong>Returns: </strong>{store.returns}</p>}
          {store.email && <p className="mt-2">Questions? <a href={"mailto:" + store.email} className="underline">{store.email}</a></p>}
        </div>
      )}
    </div>
  );
}
