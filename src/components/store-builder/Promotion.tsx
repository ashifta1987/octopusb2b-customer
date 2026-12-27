"use client";
import { useEffect, useState, useLayoutEffect, useRef } from "react";
import { CampaignMark, CampaignKit, SocialCaption } from "./CampaignKit";
import {
  loadKits,
  attachLogo,
} from "@/app/dropship/store-builder/brand-actions";
import { prepareCampaign } from "@/app/dropship/store-builder/campaign-actions";
import { png } from "@/lib/brand-png";
import { applyBrand, usable, type Entry } from "@/lib/brand-kit";
import { motifs, type Campaign, type Motif } from "@/lib/store-campaign";
import { MarketingPlanner } from "./MarketingPlanner";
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
  preview: (
    change: Change | null,
    before: boolean,
    mark?: React.ReactNode,
  ) => void;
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
  const [planning, setPlanning] = useState(false);
  const [plannerOrigin, setPlannerOrigin] = useState("");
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
  const [library, setLibrary] = useState<{ owner: string; entries: Entry[] }>();
  const [problem, setProblem] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [slot, setSlot] = useState(0);
  const [caption, setCaption] = useState("");
  const [motif, setMotif] = useState<Motif>("halo");
  const entry = library?.entries.find((e) => e.slot === slot);
  const kit = entry?.recipe;
  const selection =
    entry && library
      ? { slot: entry.slot, version: entry.version, owner: library.owner }
      : undefined;
  const resetKit = (n: number) => {
    setPlannerOrigin("");
    setSlot(n);
    setCaption("");
    setBrand(undefined);
    setInclude(false);
    setError("");
  };
  useEffect(() => {
    let active = true;
    if (!ready) return;
    setProblem("");
    loadKits(draft)
      .then((r) => {
        if (!active) return;
        if (!r.entries) {
          setProblem(r.error || "Could not load kits.");
          return;
        }
        setLibrary({ entries: r.entries, owner: r.owner });
      })
      .catch(() => {
        if (active) setProblem("Could not load saved kits.");
      });
    return () => {
      active = false;
    };
  }, [draft, ready, refresh]);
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
      change?.studio.promo && !original && kit ? (
        <CampaignMark kit={kit} />
      ) : undefined,
    );
  };
  const verify = async (applying = false) => {
    if (!item || !ready) return false;
    lock(true);
    setError("");
    try {
      const seen = {
        image: item.image,
        title: item.title,
        priceCents: item.priceCents,
      };
      if (slot && !selection) throw Error();
      const result: Awaited<
        ReturnType<typeof prepareCampaign> | ReturnType<typeof preparePromotion>
      > = selection
        ? await prepareCampaign(draft, product, seen, selection)
        : await preparePromotion(draft, product, undefined, seen);
      if ("error" in result) {
        setError(result.error);
        return false;
      }
      setChecked(new Date(result.checkedAt).toLocaleTimeString());
      if (applying && offer) {
        if (kit) {
          const logo = await attachLogo(draft, await png(kit));
          if ("error" in logo) {
            setError(logo.error);
            return false;
          }
          apply({ ...offer, studio: { ...offer.studio, logo: logo.asset } });
        } else apply(offer);
      }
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
      const seen = {
        image: item.image,
        title: item.title,
        priceCents: item.priceCents,
      };
      if (slot && !selection) throw Error();
      let checkedAt: string,
        campaign: Campaign | undefined,
        generated:
          { heading: string; style: Promo["style"]; brand: Brand } | undefined;
      if (selection) {
        const result = await prepareCampaign(
          draft,
          product,
          seen,
          selection,
          ai
            ? brief.trim() ||
                "Create a concise product feature in the saved brand style."
            : undefined,
        );
        if ("error" in result) {
          setError(result.error);
          return;
        }
        checkedAt = result.checkedAt;
        campaign = result.campaign;
      } else {
        const result = await preparePromotion(
          draft,
          product,
          ai ? brief.trim() || ideas(item).brief : undefined,
          seen,
        );
        if ("error" in result) {
          setError(result.error);
          return;
        }
        checkedAt = result.checkedAt;
        if ("brand" in result) generated = result;
      }
      if (ai && selection && !campaign) throw Error();
      const next = {
        product,
        style: campaign?.style ?? (generated ? generated.style : style),
        heading:
          campaign?.heading ?? (generated ? generated.heading : heading.trim()),
        label: campaign?.label ?? label.trim(),
      };
      const promo = readPromo(
        next,
        items.map((x) => x.id),
      );
      if (!promo) {
        setError("Use plain text for the label and headline.");
        return;
      }
      if (ai) setPlannerOrigin("");
      if (campaign) {
        setCaption(campaign.caption);
        setLabel(campaign.label);
        setStyle(campaign.style);
        setHeading(campaign.heading);
        setMotif(campaign.motif);
      }
      if (generated) {
        setBrand(generated.brand);
        setInclude(true);
        setHeading(generated.heading);
        setStyle(generated.style);
      }
      const design = kit
        ? applyBrand(now.design, kit)
        : {
            ...now.design,
            ...(generated ? generated.brand : include ? brand : {}),
          };
      const studio = { ...now.studio, promo };
      if (first)
        studio.order = [
          "banner",
          ...studio.order.filter((k) => k !== "banner"),
        ];
      setChecked(new Date(checkedAt).toLocaleTimeString());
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
  const allowed =
    ready &&
    (!slot || (!!kit && usable(kit))) &&
    !!item.image &&
    !!item.priceCents &&
    item.available;
  return (
    <div className={css.section} ref={root}>
      {offer ? (
        <>
          <h3>
            {offer.studio.promo ? "Review promotion" : "Remove promotion?"}
          </h3>
          <p role="status" className={css.help}>
            {offer.studio.promo
              ? (plannerOrigin ||
                  (brand || caption ? "AI-assisted" : "Manual")) +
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
              {kit && (
                <p className={css.help}>
                  <strong>{kit.name}</strong> · {motifs[motif]} graphics.
                  Applying sets the store logo, colours and heading font.
                  Downloading alone leaves your store unchanged.
                </p>
              )}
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
              kit={kit}
              motif={motif}
              brand={now.name.trim() || draft.name}
              logo={offer.studio.logo}
              design={offer.design}
              promo={offer.studio.promo}
              market={draft.country}
              verify={verify}
            />
          )}
          {!!offer.studio.promo && !before && (kit || caption) && (
            <SocialCaption
              caption={
                caption ||
                [offer.studio.promo.heading, now.name.trim()].join(" · ")
              }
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
              if (!offer.studio.promo) apply(offer);
              else await verify(true);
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
              resetKit(0);
              setMotif("halo");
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
          <div
            className={css.promoSwitch}
            role="group"
            aria-label="Promotion tools"
          >
            <button
              type="button"
              aria-pressed={!planning}
              onClick={() => setPlanning(false)}
            >
              Single banner
            </button>
            <button
              type="button"
              aria-pressed={planning}
              onClick={() => setPlanning(true)}
            >
              Campaign planner
            </button>
          </div>
          <h3>
            {planning ? "Seasonal campaign planner" : "Homepage promotion"}
          </h3>
          <p className={css.help}>
            {planning
              ? "Choose a product and branding for your private calendar. Nothing is posted automatically."
              : "Create a website banner, square post, portrait and story from one selected product. Preview or download before applying."}
          </p>
          {ready && (
            <CampaignKit
              entries={library?.entries}
              slot={slot}
              change={resetKit}
              problem={problem}
              reload={() => {
                resetKit(0);
                setLibrary(undefined);
                setRefresh((n) => n + 1);
              }}
            />
          )}
          <label>
            Featured product
            <select
              value={product}
              onChange={(e) => {
                setPlannerOrigin("");
                setProduct(e.target.value);
                setCaption("");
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
          {planning && allowed && (
            <MarketingPlanner
              key={JSON.stringify([
                item.id,
                slot,
                selection?.owner,
                selection?.version,
              ])}
              draft={draft}
              item={item}
              selection={selection}
              kit={kit}
              design={now.design}
              logo={now.studio.logo}
              name={now.name.trim() || draft.name}
              usage={usage}
              lock={lock}
              refresh={() => setAttempt((n) => n + 1)}
              transfer={(post, ai) => {
                setPlannerOrigin(ai ? "AI-assisted calendar" : "Calendar");
                setCaption(post.caption);
                setStyle(post.style);
                setLabel(post.label);
                setHeading(post.heading);
                setMotif(post.motif);
                setBrand(undefined);
                setInclude(false);
                setPlanning(false);
                setBrief("");
                setError("");
              }}
            />
          )}
          {!planning && (
            <>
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
              {(kit || plannerOrigin) && (
                <label>
                  Graphic motif
                  <select
                    value={motif}
                    onChange={(e) => setMotif(e.target.value as Motif)}
                  >
                    {(Object.keys(motifs) as Motif[]).map((m) => (
                      <option key={m} value={m}>
                        {motifs[m]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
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
                {kit
                  ? "One AI request creates a headline, label, layout, motif and social caption. Your saved kit and approved product photo stay fixed. Check the wording before sharing."
                  : "AI suggests a headline, layout and styling using your saved store name, market and selected category. The photo and price come from My Products."}
              </p>
              <button
                type="button"
                onClick={() =>
                  setBrief(
                    kit
                      ? "Show how this product fits into a daily routine. Keep the tone inviting and the headline short."
                      : ideas(item).brief,
                  )
                }
              >
                Suggest a brief for this product
              </button>
              <label>
                Brand direction
                <textarea
                  rows={3}
                  maxLength={130}
                  value={brief}
                  onChange={(e) => setBrief(e.target.value.replace(/\s/g, " "))}
                  placeholder={
                    kit
                      ? "A calm, product-led campaign for everyday use"
                      : ideas(item).brief
                  }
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
                {kit ? "Generate campaign with AI" : "Generate banner with AI"}
              </button>
              <p className={css.help}>
                {usage === undefined
                  ? "Checking allowance…"
                  : usage?.retryAt
                    ? "AI available again " +
                      new Date(usage.retryAt).toLocaleString()
                    : usage
                      ? usage.remaining +
                        " of " +
                        usage.limit +
                        " AI requests left"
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
        </>
      )}
    </div>
  );
}
