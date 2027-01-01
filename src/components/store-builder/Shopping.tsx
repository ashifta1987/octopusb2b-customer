"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
  type ComponentProps,
} from "react";
import {
  countryLabel,
  money,
  type HostedStore,
  type HostedItem,
} from "@/lib/hosted-store";

type Line = { slot: number; title: string; option: string; qty: number };
type Item = Line & { product: HostedItem };
const same = (a: Line, b: Line) => a.slot === b.slot && a.option === b.option;
const choices = (p: HostedItem) =>
  Array.from(new Set(p.options?.filter((x) => x.trim()) ?? []));
// Rebuild prices and availability from the public catalogue. Slots can be reused.
function resolve(raw: unknown, store: HostedStore) {
  const items: Item[] = [];
  if (Array.isArray(raw))
    for (const line of raw) {
      const product = store.products.find((p) => p.index === line?.slot);
      if (
        !product?.available ||
        product.priceCents <= 0 ||
        product.title !== line.title ||
        !Number.isInteger(line.qty) ||
        line.qty < 1 ||
        line.qty > 99
      )
        continue;
      const opts = choices(product);
      if (
        (opts.length ? !opts.includes(line.option) : line.option !== "") ||
        items.some((i) => same(i, line))
      )
        continue;
      items.push({
        product,
        qty: line.qty,
        option: line.option,
        title: product.title,
        slot: product.index,
      });
    }
  return items;
}
const primary =
  "inline-flex min-h-12 items-center justify-center rounded-xl bg-slate-900 px-5 font-semibold text-white hover:bg-slate-700 disabled:opacity-50 cursor-pointer";
const secondary =
  "inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-400 bg-white px-5 font-semibold text-slate-900 cursor-pointer";
const field =
  "mt-1 block w-full min-w-0 rounded-lg border border-slate-300 bg-white p-3 text-base text-slate-900";
const Basket = createContext<{
  count: number;
  ready: boolean;
  choose: (line: Line, buy: boolean, stay?: boolean) => void;
  lines: Item[];
  error: string;
} | null>(null);
// Private previews navigate inside the editor without changing its URL.
const PreviewNavigation = createContext<((to: string) => void) | null>(null);
function ShopLink({ href, ...props }: ComponentProps<"a"> & { href: string }) {
  const navigate = useContext(PreviewNavigation);
  if (!navigate) return <a href={href} {...props} />;
  const { children, className, style, "aria-label": label } = props;
  return (
    <button
      type="button"
      data-shopping=""
      aria-label={label}
      className={className}
      style={style}
      onClick={() => navigate(href)}
    >
      {children}
    </button>
  );
}
function CartIcon({ count }: { count: number }) {
  return (
    <ShopLink
      data-shopping=""
      aria-label={"Cart (" + count + ")"}
      href="#cart"
      className="inline-flex min-h-12 shrink-0 items-center justify-center gap-1 rounded-full border border-current px-3"
      style={{ textDecoration: "none" }}
    >
      <svg
        aria-hidden="true"
        width="23"
        height="23"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M2 3h3l3 12h11l2.5-9H6" />
        <circle cx="9" cy="20" r="1.3" />
        <circle cx="18" cy="20" r="1.3" />
      </svg>
      <span
        aria-live="polite"
        className="inline-flex min-w-6 h-6 items-center justify-center rounded-full bg-slate-900 px-1.5 text-xs font-bold text-white tabular-nums"
      >
        {count}
      </span>
    </ShopLink>
  );
}
export function CartLink() {
  const cart = useContext(Basket);
  return cart ? <CartIcon count={cart.count} /> : null;
}
export function CardAdd({ product: p }: { product: HostedItem }) {
  const cart = useContext(Basket);
  const opts = choices(p);
  const [selection, setSelection] = useState("");
  const [attempted, setAttempted] = useState(false);
  if (!cart) return null;
  const option = opts.includes(selection) ? selection : (opts[0] ?? "");
  const line = { slot: p.index, title: p.title, qty: 1, option };
  const qty = cart.lines.find((i) => same(i, line))?.qty ?? 0;
  const available = p.available && p.priceCents > 0;
  return (
    <div className="mt-auto grid min-w-0 gap-2 pt-2">
      {available && opts.length > 1 && (
        <select
          aria-label={"Option for " + p.title}
          value={option}
          onChange={(e) => {
            setSelection(e.target.value);
            setAttempted(false);
          }}
          className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 text-base text-slate-900"
        >
          {opts.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      )}
      <button
        type="button"
        data-shopping=""
        aria-label={
          (available ? "Add to Cart" : "Unavailable") + " — " + p.title
        }
        disabled={!cart.ready || !available || qty >= 99}
        onClick={() => {
          setAttempted(true);
          cart.choose(line, false, true);
        }}
        className="min-h-12 w-full cursor-pointer rounded-xl bg-slate-900 px-2 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-default disabled:opacity-60"
        style={{
          backgroundColor: "var(--accent, #0f172a)",
          color: "var(--contrast, white)",
        }}
      >
        {!available
          ? "Unavailable"
          : qty >= 99
            ? "Limit reached"
            : "Add to Cart"}
      </button>
      <div role="status" className="min-h-11 text-center text-sm">
        {attempted && cart.error ? (
          cart.error
        ) : qty > 0 ? (
          <ShopLink
            data-shopping=""
            className="inline-flex min-h-11 items-center underline"
            href="#cart"
          >
            {qty} in cart · View cart
          </ShopLink>
        ) : null}
      </div>
    </div>
  );
}
function Quantity({
  value,
  change,
}: {
  value: number;
  change: (n: number) => void;
}) {
  return (
    <div className="inline-flex items-center rounded-xl border border-slate-300 bg-white text-slate-900">
      <button
        data-shopping=""
        type="button"
        aria-label="Decrease quantity"
        className="size-11 cursor-pointer disabled:opacity-30"
        disabled={value <= 1}
        onClick={() => change(value - 1)}
      >
        −
      </button>
      <strong className="w-8 text-center tabular-nums">{value}</strong>
      <button
        data-shopping=""
        type="button"
        aria-label="Increase quantity"
        className="size-11 cursor-pointer disabled:opacity-30"
        disabled={value >= 99}
        onClick={() => change(value + 1)}
      >
        +
      </button>
    </div>
  );
}
export function Purchase({ product: p }: { product: HostedItem }) {
  const cart = useContext(Basket);
  const [qty, setQty] = useState(1);
  const opts = choices(p);
  const [option, setOption] = useState(opts[0] ?? "");
  if (!cart || !p.available || p.priceCents <= 0) return null;
  const select = (buy: boolean) =>
    cart.choose({ slot: p.index, title: p.title, qty, option }, buy);
  return (
    <section
      aria-label="Shopping options"
      className="my-5 grid min-w-0 gap-3 text-base"
    >
      {opts.length > 0 && (
        <label className="min-w-0">
          Option
          <select
            className={field}
            value={option}
            onChange={(e) => setOption(e.target.value)}
          >
            {opts.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </label>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <span>Quantity</span>
        <Quantity value={qty} change={setQty} />
        <strong>{money(qty * p.priceCents)}</strong>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <button
          data-shopping=""
          type="button"
          className={secondary}
          disabled={!cart.ready}
          onClick={() => select(false)}
        >
          Add to Cart
        </button>
        <button
          data-shopping=""
          type="button"
          className={primary}
          disabled={!cart.ready}
          onClick={() => select(true)}
        >
          Buy Now
        </button>
      </div>
      <small>Checkout preview only. No orders or payments.</small>
      {cart.error && <span role="alert">{cart.error}</span>}
    </section>
  );
}
export function Shopping({
  store,
  handle,
  root,
  onBrowse,
  children,
}: {
  store: HostedStore;
  handle: string;
  root: string;
  onBrowse?: (slot: number) => void;
  children: ReactNode;
}) {
  const embedded = !!onBrowse;
  const key = "hosted-cart:v1:" + handle.toLowerCase();
  const [lines, setLines] = useState<Item[]>([]);
  const [direct, setDirect] = useState<Item[]>([]);
  const [screen, setScreen] = useState("");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (embedded) {
      setLines((old) => resolve(old, store));
      setDirect((old) => resolve(old, store));
      setReady(true);
      return;
    }
    const read = (suffix: string) => {
      try {
        return resolve(
          JSON.parse(sessionStorage.getItem(key + suffix) ?? "[]"),
          store,
        );
      } catch {
        return [];
      }
    };
    const sync = () => {
      setLines(read(""));
      setDirect(read(":buy"));
      setReady(true);
    };
    const navigate = () => {
      setScreen(location.hash);
      setError("");
    };
    sync();
    navigate();
    window.addEventListener("hashchange", navigate);
    window.addEventListener("pageshow", sync);
    return () => {
      window.removeEventListener("hashchange", navigate);
      window.removeEventListener("pageshow", sync);
    };
  }, [embedded, key, store]);
  useEffect(() => {
    if (heading.current) {
      heading.current.focus();
      if (embedded) return;
      window.scrollTo(0, 0);
    }
  }, [screen, embedded]);
  function navigate(to: string) {
    setError("");
    if (to.startsWith("#")) setScreen(to);
    else {
      setScreen("");
      onBrowse?.(Number(to.match(/\/p\/(\d+)$/)?.[1] ?? 0));
    }
  }
  const navigation = embedded ? navigate : null;
  function save(next: Line[], buy = false) {
    const items = resolve(next, store);
    try {
      if (!embedded)
        sessionStorage.setItem(
          key + (buy ? ":buy" : ""),
          JSON.stringify(
            items.map(({ slot, title, option, qty }) => ({
              slot,
              title,
              option,
              qty,
            })),
          ),
        );
    } catch {
      setError("Allow browser storage to keep items in this cart.");
      return false;
    }
    if (buy) setDirect(items);
    else setLines(items);
    setError("");
    return true;
  }
  function choose(line: Line, buy: boolean, stay = false) {
    const found = lines.find((i) => same(i, line));
    if (!buy && found && found.qty + line.qty > 99) {
      setError("Maximum 99 per option. Adjust your cart quantity.");
      return;
    }
    if (
      save(
        buy
          ? [line]
          : found
            ? lines.map((i) =>
                i === found ? { ...i, qty: i.qty + line.qty } : i,
              )
            : [...lines, line],
        buy,
      ) &&
      !stay
    ) {
      const target = buy ? "#buy-now" : "#cart";
      if (embedded) navigate(target);
      else location.hash = target;
    }
  }
  const cart = screen === "#cart";
  const buy = screen === "#buy-now";
  if (!cart && !buy && screen !== "#checkout")
    return (
      <PreviewNavigation.Provider value={navigation}>
        <Basket.Provider
          value={{
            count: lines.reduce((n, i) => n + i.qty, 0),
            ready,
            lines,
            choose,
            error,
          }}
        >
          {children}
        </Basket.Provider>
      </PreviewNavigation.Provider>
    );
  const items = buy ? direct : lines;
  const total = items.reduce((n, i) => n + i.qty * i.product.priceCents, 0);
  return (
    <PreviewNavigation.Provider value={navigation}>
      <div
        className={
          (embedded ? "@container " : "min-h-screen ") +
          "bg-slate-50 text-base text-slate-900 [overflow-wrap:anywhere]"
        }
      >
        <div className="mx-auto max-w-5xl px-4 py-6">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-5">
            <ShopLink href={root || "/"} className="text-xl font-bold">
              {store.name}
            </ShopLink>
            <ShopLink href={root || "/"} className="py-2 text-sm underline">
              Continue shopping
            </ShopLink>
            <CartIcon count={lines.reduce((n, i) => n + i.qty, 0)} />
          </header>
          <h1
            tabIndex={-1}
            ref={heading}
            className="mt-8 text-3xl font-bold tracking-tight outline-none"
          >
            {cart ? "Your cart" : "Checkout preview"}
          </h1>
          <p className="mt-3 mb-6 text-sm text-slate-600">
            Delivery to {countryLabel(store.country)} · USD · Orders and
            payments are disabled.
          </p>
          {error && <p role="alert">{error}</p>}
          {!items.length ? (
            <div className="rounded-2xl bg-white p-6">
              <p className="mb-4">
                No items available. Products may have changed.
              </p>
              <ShopLink href={root || "/"} className={primary}>
                Browse products
              </ShopLink>
            </div>
          ) : (
            <div
              className={
                "grid items-start gap-5 " +
                (embedded
                  ? "@[800px]:grid-cols-[1.3fr_1fr]"
                  : "lg:grid-cols-[1.3fr_1fr]")
              }
            >
              <section
                aria-label="Items"
                className="min-w-0 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white px-5"
              >
                {items.map((i) => (
                  <article
                    className="flex gap-3 py-5"
                    key={JSON.stringify([i.slot, i.option])}
                  >
                    {i.product.image && (
                      <img
                        src={i.product.image}
                        alt=""
                        referrerPolicy="no-referrer"
                        className={
                          "size-16 shrink-0 rounded-lg object-contain " +
                          (embedded ? "" : "sm:size-24")
                        }
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <ShopLink
                        className="font-semibold"
                        href={root + "/p/" + i.slot}
                      >
                        {i.title}
                      </ShopLink>
                      {i.option && <p>{i.option}</p>}
                      <div className="my-2 flex flex-wrap justify-between gap-2">
                        <span>
                          {money(i.product.priceCents)} × {i.qty}
                        </span>
                        <strong>{money(i.product.priceCents * i.qty)}</strong>
                      </div>
                      {cart && (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Quantity
                            value={i.qty}
                            change={(qty) =>
                              save(
                                lines.map((l) => (l === i ? { ...l, qty } : l)),
                              )
                            }
                          />
                          <button
                            data-shopping=""
                            className="min-h-11 cursor-pointer text-sm underline"
                            onClick={() => save(lines.filter((l) => l !== i))}
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </section>
              <section className="grid min-w-0 gap-4 rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap justify-between gap-2 text-lg font-bold">
                  <span>Subtotal</span>
                  <span>{money(total)} USD</span>
                </div>
                {cart ? (
                  <ShopLink className={primary} href="#checkout">
                    Checkout
                  </ShopLink>
                ) : (
                  <>
                    <ShopLink
                      href={buy ? root + "/p/" + items[0].slot : "#cart"}
                      className="text-sm underline"
                    >
                      {buy ? "Back to product" : "Edit cart"}
                    </ShopLink>
                    <Delivery
                      key={screen}
                      country={countryLabel(store.country)}
                    />
                  </>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </PreviewNavigation.Provider>
  );
}
function Delivery({ country }: { country: string }) {
  const [review, setReview] = useState(false);
  const [values, setValues] = useState(["", "", "", "", ""]);
  const labels = [
    "Full name",
    "Email",
    "Street address",
    "City",
    "Postal code (optional)",
  ];
  return (
    <>
      <h2 className="text-xl font-semibold">
        {review ? "Review delivery details" : "Delivery details"}
      </h2>
      {review ? (
        <>
          <div>
            {values.map((v, i) => v && <p key={i}>{v}</p>)}
            <p>{country}</p>
          </div>
          <button className={secondary} onClick={() => setReview(false)}>
            Edit details
          </button>
          <div role="status" className="rounded-xl bg-slate-100 p-4">
            <strong>Payment unavailable</strong>
            <p>No order has been placed or payment taken.</p>
          </div>
          <button className={primary} disabled>
            Place order unavailable
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-slate-600">
            Use sample details only. This preview keeps them on this page.
          </p>
          <div className="grid gap-3">
            {labels.map((label, i) => (
              <label key={label} className="text-sm font-medium">
                {label}
                <input
                  className={field}
                  type={i === 1 ? "email" : "text"}
                  autoComplete="off"
                  required={i !== 4}
                  maxLength={160}
                  pattern={i === 1 || i === 4 ? undefined : ".*\\S.*"}
                  value={values[i]}
                  onChange={(e) =>
                    setValues(
                      values.map((v, j) => (i === j ? e.target.value : v)),
                    )
                  }
                />
              </label>
            ))}
            <p>Country · {country}</p>
            <button
              data-shopping=""
              type="button"
              className={primary}
              onClick={(e) => {
                const inputs =
                  e.currentTarget.parentElement!.querySelectorAll("input");
                if (Array.from(inputs).every((i) => i.reportValidity()))
                  setReview(true);
              }}
            >
              Review order
            </button>
          </div>
        </>
      )}
    </>
  );
}
