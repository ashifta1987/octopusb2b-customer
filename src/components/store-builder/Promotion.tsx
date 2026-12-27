"use client";
import { useEffect, useState, useLayoutEffect, useRef } from "react";
import { MarketingArt } from "./MarketingArt";
import { ideas } from "@/lib/store-marketing";
import { preparePromotion } from "@/app/dropship/store-builder/promotion-actions";
import { pageAllowance } from "@/app/dropship/store-builder/content-actions";
import {
  readPromo,
  styles,
  type Promo,
  type StudioContent,
} from "@/lib/studio-content";
import { money, type HostedItem } from "@/lib/hosted-store";
import type { Design } from "@/lib/store-design";
import type { Draft } from "@/lib/store-builder";
import type { PageUsage } from "@/lib/store-pages";
import css from "./Studio.module.css";

type Change = { design: Design; studio: StudioContent };
type Brand = Pick<Design, "accent" | "paper" | "frame" | "font">;
type Props = {
  draft: Draft;
  now: Change & { name: string };
  items: (HostedItem & { id: string })[];
  ready: boolean;
  lock: (busy: boolean) => void;
  preview: (change: Change | null, before: boolean) => void;
  apply: (change: Change) => void;
};
const names = {
  spotlight: "Spotlight",
  editorial: "Editorial",
  ribbon: "Ribbon",
};
export function Promotion({
  draft,
  now,
  items,
  ready,
  lock,
  preview,
  apply,
}: Props) {
  const saved = now.studio.promo;
  const [product, setProduct] = useState(
    saved && "product" in saved ? saved.product : items[0]?.id || "",
  );
  const item = items.find((x) => x.id === product);
  const [heading, setHeading] = useState(
    saved?.heading || (item ? ideas(item).headline : "A closer look"),
  );
  const [label, setLabel] = useState(saved?.label ?? "In focus");
  const [style, setStyle] = useState<Promo["style"]>(
    saved?.style ?? "spotlight",
  );
  const [brief, setBrief] = useState("");
  const [brand, setBrand] = useState<Brand>();
  const [include, setInclude] = useState(false);
  const [first, setFirst] = useState(
    !saved || now.studio.order[0] === "banner",
  );
  const [offer, setOffer] = useState<Change>();
  const [before, setBefore] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [usage, setUsage] = useState<PageUsage | null>();
  const [attempt, setAttempt] = useState(0);
  const [checked, setChecked] = useState("");
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    pageAllowance()
      .then((x) => {
        if (active) setUsage(x);
      })
      .catch(() => {
        if (active) setUsage(null);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  useLayoutEffect(() => {
    root.current?.parentElement?.scrollTo(0, 0);
  }, [offer]);
  const show = (change?: Change, original = false) => {
    setOffer(change);
    setBefore(original);
    preview(
      change
        ? original
          ? { design: now.design, studio: now.studio }
          : change
        : null,
      original,
    );
  };
  const verify = async () => {
    if (!item || !ready) return false;
    lock(true);
    setError("");
    try {
      const result = await preparePromotion(draft, product, undefined, {
        image: item.image,
        title: item.title,
        priceCents: item.priceCents,
      });
      if ("error" in result) {
        setError(result.error);
        return false;
      }
      setChecked(new Date(result.checkedAt).toLocaleTimeString());
      return true;
    } catch {
      setError("Unable to verify this listing. Try again.");
      return false;
    } finally {
      lock(false);
    }
  };
  const propose = async (ai: boolean) => {
    if (!item || !ready || busy) return;
    setError("");
    setBusy(true);
    lock(true);
    try {
      const result = await preparePromotion(
        draft,
        product,
        ai ? brief.trim() || ideas(item).brief : undefined,
        { image: item.image, title: item.title, priceCents: item.priceCents },
      );
      if ("error" in result) {
        setError(result.error);
        return;
      }
      const generated = "brand" in result;
      const next = {
        product,
        style: generated ? result.style : style,
        heading: generated ? result.heading : heading.trim(),
        label: label.trim(),
      };
      const promo = readPromo(
        next,
        items.map((x) => x.id),
      );
      if (!promo) {
        setError("Use plain text for the label and headline.");
        return;
      }
      if (generated) {
        setBrand(result.brand);
        setInclude(true);
        setHeading(result.heading);
        setStyle(result.style);
      }
      const design = {
        ...now.design,
        ...(generated ? result.brand : include ? brand : {}),
      };
      const studio = { ...now.studio, promo };
      if (first)
        studio.order = [
          "banner",
          ...studio.order.filter((k) => k !== "banner"),
        ];
      setChecked(new Date(result.checkedAt).toLocaleTimeString());
      show({ design, studio });
    } catch {
      setError("Could not verify the banner. Try again.");
    } finally {
      setBusy(false);
      lock(false);
      if (ai) setAttempt((x) => x + 1);
    }
  };
  if (!item) return <p>Select an item from My Products.</p>;
  const allowed = ready && !!item.image && !!item.priceCents && item.available;
  return (
    <div className={css.section} ref={root}>
      {offer ? (
        <>
          <h3>
            {offer.studio.promo ? "Review promotion" : "Remove promotion?"}
          </h3>
          <p role="status" className={css.help}>
            {offer.studio.promo
              ? (brand ? "AI-assisted" : "Manual") +
                " · Stock checked " +
                checked
              : "The product stays in your catalogue."}
          </p>
          <div className={css.promoSwitch}>
            {["Before", "After"].map((x, i) => (
              <button
                key={x}
                type="button"
                aria-pressed={before === (i === 0)}
                onClick={() => show(offer, i === 0)}
              >
                {x}
              </button>
            ))}
          </div>
          {offer.studio.promo && (
            <>
              <strong>{offer.studio.promo.heading}</strong>
              <p className={css.help}>
                {names[style]} · {item.title} · {money(item.priceCents)}
              </p>
              {brand && (
                <>
                  <label className={css.check}>
                    <input
                      type="checkbox"
                      checked={include}
                      disabled={before}
                      onChange={(e) => {
                        setInclude(e.target.checked);
                        show({
                          ...offer,
                          design: e.target.checked
                            ? { ...now.design, ...brand }
                            : now.design,
                        });
                      }}
                    />
                    Use AI styling across this theme
                  </label>
                  <span className={css.palette}>
                    <i style={{ backgroundColor: brand.paper }} />
                    {brand.paper}
                    <i style={{ backgroundColor: brand.accent }} />
                    {brand.accent} · {brand.font} · {brand.frame}
                  </span>
                </>
              )}
              <p className={css.help}>
                Check the photo, headline and product link in Preview.{" "}
                {first ? "The banner section moves to the top." : ""} Your
                existing artwork stays in place within that section.
              </p>
            </>
          )}
          {offer.studio.promo && !before && (
            <MarketingArt
              item={item}
              brand={now.name.trim() || draft.name}
              logo={offer.studio.logo}
              design={offer.design}
              promo={offer.studio.promo}
              market={draft.country}
              verify={verify}
            />
          )}
          {error && (
            <p role="alert" className={css.error}>
              {error}
            </p>
          )}
          <button
            type="button"
            className={css.primary}
            disabled={before || (!!offer.studio.promo && !allowed)}
            onClick={async () => {
              if (!offer.studio.promo || (await verify())) apply(offer);
            }}
          >
            {offer.studio.promo ? "Apply promotion" : "Confirm removal"}
          </button>
          {offer.studio.promo && (
            <button type="button" onClick={() => show()}>
              Edit proposal
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              show();
              setHeading(saved?.heading || "A closer look");
              setStyle(saved?.style ?? "spotlight");
              setLabel(saved?.label ?? "In focus");
              setProduct(
                saved && "product" in saved ? saved.product : items[0].id,
              );
              setBrand(undefined);
              setInclude(false);
              setFirst(!saved || now.studio.order[0] === "banner");
              setBrief("");
            }}
          >
            Discard proposal
          </button>
          <p className={css.help}>
            Applies in the editor only. You can undo before saving. Publishing
            is separate.
          </p>
        </>
      ) : (
        <>
          <h3>Homepage promotion</h3>
          <p className={css.help}>
            Preview a banner or generate one with AI. Get matching website,
            square and story images before applying the design.
          </p>
          <label>
            Featured product
            <select
              value={product}
              onChange={(e) => {
                setProduct(e.target.value);
                setBrand(undefined);
                setInclude(false);
                const selected = items.find((x) => x.id === e.target.value);
                setHeading(
                  selected ? ideas(selected).headline : "A closer look",
                );
                setBrief("");
                setLabel("In focus");
                setError("");
              }}
            >
              {items.map((x) => (
                <option value={x.id} key={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          </label>
          <div className={css.featureItem}>
            {item.image && <img alt="" src={item.image} />}
            <span>
              My Products<strong>{money(item.priceCents)}</strong>
            </span>
          </div>
          {!allowed && (
            <p role="alert">
              Check your selected items, stock, photos and prices in Store
              Builder.
            </p>
          )}
          <label>
            Banner layout
            <select
              value={style}
              onChange={(e) => setStyle(e.target.value as Promo["style"])}
            >
              {styles.map((x) => (
                <option key={x} value={x}>
                  {names[x]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Short label
            <input
              maxLength={36}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          <label>
            Banner headline
            <input
              maxLength={80}
              value={heading}
              onChange={(e) => setHeading(e.target.value)}
            />
          </label>
          <label className={css.check}>
            <input
              type="checkbox"
              checked={first}
              onChange={(e) => setFirst(e.target.checked)}
            />
            Move the banner section to the top
          </label>
          <button
            type="button"
            className={css.primary}
            onClick={() => propose(false)}
            disabled={!allowed || !heading.trim() || busy}
          >
            {busy ? "Checking…" : "Preview banner"}
          </button>
          {error && (
            <p className={css.error} role="alert">
              {error}
            </p>
          )}
          <h3>Generate with AI</h3>
          <p className={css.help}>
            AI suggests a headline, layout and brand styling from your brief,
            saved store name, market and selected category. The photo and price
            come from your listing. Leave the direction blank to use the
            suggested brief.
          </p>
          <button type="button" onClick={() => setBrief(ideas(item).brief)}>
            Suggest a brief for this product
          </button>
          <label>
            Brand direction
            <textarea
              rows={3}
              maxLength={130}
              value={brief}
              onChange={(e) => setBrief(e.target.value.replace(/\s/g, " "))}
              placeholder={ideas(item).brief}
            />
          </label>
          <button
            type="button"
            disabled={
              !allowed ||
              busy ||
              (!!brief.trim() && brief.trim().length < 3) ||
              usage === undefined ||
              !!usage?.retryAt
            }
            onClick={() => propose(true)}
          >
            Generate banner with AI
          </button>
          <p className={css.help}>
            {usage === undefined
              ? "Checking allowance…"
              : usage?.retryAt
                ? "AI available again " +
                  new Date(usage.retryAt).toLocaleString()
                : usage
                  ? usage.remaining + " of " + usage.limit + " AI requests left"
                  : "Allowance unknown"}
          </p>
          <button type="button" onClick={() => setAttempt((x) => x + 1)}>
            Refresh allowance
          </button>
          {saved && (
            <button
              type="button"
              onClick={() =>
                show({
                  design: now.design,
                  studio: { ...now.studio, promo: undefined },
                })
              }
            >
              Remove promotion
            </button>
          )}
        </>
      )}
    </div>
  );
}
