"use client";
import { useContext, useState, useRef } from "react";
import {
  LiveRatesProvider,
  RatesContext,
  type LiveItem,
} from "@/components/catalogue/LiveRates";
import { AccountReviewPanel, ReviewButton } from "./McpAccountReview";
import type { AccountReview } from "@/lib/store-mcp-review";
import { StoreCanvas } from "./StoreCanvas";
import { themes } from "@/lib/store-design";
import {
  parseOptions,
  renderProposal,
  type PreviewOptions,
} from "@/lib/store-mcp-proposal";
import type { Slug } from "@/lib/store-pages";
import { money } from "@/lib/hosted-store";
import type { Draft, StoreProduct } from "@/lib/store-builder";
import css from "./McpStorePreview.module.css";

type Props = {
  draft: Draft;
  item: StoreProduct;
  parcels: LiveItem[];
  options: PreviewOptions;
  stock: number;
  revision: number;
  checked: string;
};
export function McpStorePreview(props: Props) {
  return (
    <LiveRatesProvider items={props.parcels}>
      <Proposal {...props} />
    </LiveRatesProvider>
  );
}
function Proposal({ draft, item, options, stock, checked, revision }: Props) {
  const { phase, results } = useContext(RatesContext);
  const [account, setAccount] = useState<AccountReview | null>(null);
  const [view, setView] = useState<number | Slug>(0);
  const [spec, setSpec] = useState(options);
  const [mobile, setMobile] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const go = (to: number | Slug) => {
    setView(to);
    top.current?.scrollIntoView({ block: "start" });
  };
  const set = (patch: Partial<PreviewOptions>) => {
    const v = parseOptions({ ...spec, ...patch });
    if (v) {
      setSpec(v);
      setView(0);
    }
  };
  const rate = results.get(item.id)?.cheapest;
  const [kind, value] = spec.pricing.split(":");
  let result: ReturnType<typeof renderProposal> | undefined;
  let warning = "";
  if (phase === "ready" && rate) {
    try {
      result = renderProposal(
        draft,
        [item],
        new Map([
          [
            item.id,
            {
              cents: rate.priceMinor,
              daysMin: rate.daysMin,
              daysMax: rate.daysMax,
            },
          ],
        ]),
        spec,
      );
    } catch (e) {
      warning = e instanceof Error ? e.message : "Please recheck the listing.";
    }
  } else if (phase !== "loading" && phase !== "idle")
    warning =
      "No verified UK delivery quote. Check your destination and retry.";
  else if (phase === "idle" && !rate)
    warning = "Waiting for a UK delivery quote.";
  if (account)
    return (
      <AccountReviewPanel review={account} close={() => setAccount(null)} />
    );
  return (
    <section aria-label="ChatGPT store proposal" className={css.panel}>
      <div className={css.review}>
        <div className={css.head}>
          <div>
            <p>ChatGPT · Store Agent</p>
            <h2>Private store proposal</h2>
          </div>
          <strong>Checkout off</strong>
        </div>
        <p>
          Only your selected dropshipping item is included. This preview cannot
          save or publish changes.
        </p>
        <dl>
          <div>
            <dt>My Products</dt>
            <dd>1 selected · {stock} sellable</dd>
          </div>
          <div>
            <dt>Saved UK retail</dt>
            <dd>{money(draft.prices[item.id])} USD</dd>
          </div>
          <div>
            <dt>
              {kind === "saved" ? "Proposed retail" : value + "% " + kind}
            </dt>
            <dd>{result ? money(result.line.price) + " USD" : "Pending"}</dd>
          </div>
          <div>
            <dt>Margin after fees</dt>
            <dd>
              {result ? (result.line.margin / 100).toFixed(2) + "%" : "Pending"}
            </dd>
          </div>
        </dl>
        <div className={css.controls}>
          <label>
            Theme
            <select
              value={spec.theme}
              onChange={(e) =>
                set({ theme: e.target.value as PreviewOptions["theme"] })
              }
            >
              {themes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Banner
            <select
              value={spec.banner}
              onChange={(e) => set({ banner: e.target.value })}
            >
              {["editorial", "ribbon", "spotlight", "none"].map((x) => (
                <option key={x} value={x}>
                  {x[0].toUpperCase() + x.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Pages
            <select
              value={spec.pages}
              onChange={(e) =>
                set({ pages: e.target.value as PreviewOptions["pages"] })
              }
            >
              <option value="starter">4 starter pages</option>
              <option value="none">No extra pages</option>
            </select>
          </label>
          <button type="button" onClick={() => set(options)}>
            Reset proposal
          </button>
        </div>
        <div className={css.foot}>
          <span>
            Stock checked{" "}
            <time dateTime={checked}>
              {new Date(checked).toISOString().slice(11, 19)} UTC
            </time>
          </span>
          <button type="button" onClick={() => window.location.reload()}>
            Recheck stock and delivery
          </button>
        </div>
        {result && (
          <ReviewButton
            key={JSON.stringify(spec)}
            options={spec}
            revision={revision}
            open={setAccount}
          />
        )}
        {warning && <p role="alert">{warning}</p>}
        {!result && !warning && (
          <p role="status">Checking delivery and margin…</p>
        )}
        {spec.pricing !== "saved" && (
          <button type="button" onClick={() => set({ pricing: "saved" })}>
            Use saved retail instead
          </button>
        )}
      </div>
      {result && (
        <div ref={top} className={css.frame}>
          <div className={css.bar}>
            <strong>Shopper preview</strong>
            <button
              type="button"
              aria-pressed={mobile}
              onClick={() => setMobile(!mobile)}
            >
              {mobile ? "Full width" : "Phone width"}
            </button>
          </div>
          <div className={css.device} data-phone={mobile}>
            <StoreCanvas
              key={JSON.stringify(spec)}
              store={result.store}
              privateContacts
              onPage={go}
              onView={go}
              detail={typeof view === "number" ? view : undefined}
              page={typeof view === "string" ? view : undefined}
            />
          </div>
        </div>
      )}
      <a href="/api/store-mcp/authorize" className={css.access}>
        Manage ChatGPT access
      </a>
    </section>
  );
}
