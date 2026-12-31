"use client";
import { useEffect, useState } from "react";
import { visibility, seoIdeas } from "@/app/dropship/store-builder/seo-actions";
import { pageAllowance } from "@/app/dropship/store-builder/content-actions";
import { ideasForSearch, snippet, type Suggestion } from "@/lib/store-seo";
import type { HostedItem } from "@/lib/hosted-store";
import type { StudioContent } from "@/lib/studio-content";
import type { Draft } from "@/lib/store-builder";
import type { PageUsage } from "@/lib/store-pages";
import css from "./StoreSeo.module.css";
import base from "./Studio.module.css";

type Props = {
  draft: Draft;
  content: StudioContent;
  name: string;
  headline: string;
  items: (HostedItem & { id: string })[];
  ready: boolean;
  change: (patch: Partial<StudioContent>) => void;
  view: (index: number) => void;
  lock: (v: boolean) => void;
};
const line = (v: string) => v.replace(/[\r\n\t]/g, " ");
export function StoreSeo({
  draft,
  content,
  name,
  headline,
  items,
  ready,
  change,
  view,
  lock,
}: Props) {
  const [id, setId] = useState("");
  const [live, setLive] = useState<Awaited<ReturnType<typeof visibility>>>();
  const [usage, setUsage] = useState<PageUsage | null>();
  const [ai, setAi] = useState<Suggestion>();
  const [message, setMessage] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setLive(undefined);
    setUsage(undefined);
    visibility(draft.projectRef?.id)
      .then((r) => {
        if (active) setLive(r);
      })
      .catch(() => {
        if (active) setLive({ error: "Search status unavailable." });
      });
    pageAllowance()
      .then((r) => {
        if (active) setUsage(r);
      })
      .catch(() => {
        if (active) setUsage(null);
      });
    return () => {
      active = false;
    };
  }, [refresh,draft.projectRef?.id]);
  const item = items.find((p) => p.id === id);
  const seo = item ? content.productSeo?.[item.id] : undefined;
  const title = item ? (seo?.title ?? "") : content.seoTitle;
  const description = item ? (seo?.description ?? "") : content.summary;
  const preview = snippet(
    name,
    headline,
    content,
    item ? { ...item, seo } : undefined,
  );
  const starter = item ? ideasForSearch(item, name) : undefined;
  const update = (title: string, description: string) => {
    setMessage("");
    if (!item) {
      change({ seoTitle: title, summary: description });
      return;
    }
    const productSeo = { ...content.productSeo };
    if (title.trim() || description.trim())
      productSeo[item.id] = { title, description };
    else delete productSeo[item.id];
    change({ productSeo });
  };
  const suggest = async () => {
    if (!item || !ready || busy) return;
    lock(true);
    setBusy(true);
    setAi(undefined);
    setMessage("");
    try {
      const r = await seoIdeas(draft, item.id, {
        image: item.image,
        title: item.title,
        priceCents: item.priceCents,
      });
      if ("error" in r) setMessage(r.error);
      else setAi(r.suggestion);
    } catch {
      setMessage("Could not retrieve AI suggestions.");
    } finally {
      lock(false);
      setBusy(false);
      setRefresh((n) => n + 1);
    }
  };
  const choose = (key: string) => {
    setId(key);
    setMessage("");
    setAi(undefined);
    view(items.find((p) => p.id === key)?.index ?? 0);
  };
  const duplicate =
    items.some(
      (p) =>
        p.id !== id &&
        snippet(name, headline, content, {
          ...p,
          seo: content.productSeo?.[p.id],
        }).title.toLowerCase() === preview.title.toLowerCase(),
    ) ||
    (!!item &&
      snippet(name, headline, content).title.toLowerCase() ===
        preview.title.toLowerCase());
  return (
    <section className={base.section} aria-label="Search manager">
      <h3>Search visibility</h3>
      <div className={css.live}>
        {!live ? (
          <p role="status">Checking the published store…</p>
        ) : "error" in live ? (
          <p>{live.error}</p>
        ) : (
          <>
            <div>
              <strong>
                {live.enabled ? "Indexing allowed" : "Indexing off"}
              </strong>
              <span>Published store</span>
            </div>
            <p>
              {live.count} public {live.count === 1 ? "product" : "products"} ·{" "}
              {live.urls.length} sitemap{" "}
              {live.urls.length === 1 ? "URL" : "URLs"}
            </p>
            <details>
              <summary>Published search preview</summary>
              <strong>{live.title}</strong>
              <p>{live.description}</p>
            </details>
            <a
              href={live.root + "/sitemap.xml"}
              target="_blank"
              rel="noreferrer"
            >
              Open sitemap ↗
            </a>
            {live.enabled ? (
              <details>
                <summary>Included pages</summary>
                {live.urls.map((href) => (
                  <a key={href} href={href} target="_blank" rel="noreferrer">
                    {href.slice(live.root.length) || "Homepage"}
                  </a>
                ))}
              </details>
            ) : (
              <p>The sitemap stays empty while indexing is off.</p>
            )}
          </>
        )}
        <button
          type="button"
          disabled={!live}
          onClick={() => setRefresh((n) => n + 1)}
        >
          Refresh search checks
        </button>
      </div>
      <label className={base.check}>
        <input
          type="checkbox"
          checked={content.searchable}
          onChange={(e) => change({ searchable: e.target.checked })}
        />
        Allow indexing after publishing
      </label>
      <p className={base.help}>
        The sitemap updates from your published homepage, available products and
        enabled pages. Search engines decide which pages appear.
      </p>
      <label>
        Search preview for
        <select value={id} onChange={(e) => choose(e.target.value)}>
          <option value="">Homepage</option>
          {items.map((p) => (
            <option value={p.id} key={p.id}>
              {p.title}
            </option>
          ))}
        </select>
      </label>
      <div className={css.preview}>
        <span>Draft preview</span>
        <small>
          {name}
          {item ? " › Product " + item.index : " › Home"}
        </small>
        <strong>{preview.title}</strong>
        <p>{preview.description}</p>
      </div>
      <p role="status" className={css.checks}>
        {duplicate
          ? "Another page uses this title. Try a distinct title."
          : preview.title.length > 65
            ? "The default title is long. Add a shorter title below."
            : preview.description.length < 50
              ? "Consider adding a more specific description."
              : "Title and description are within the editor limits."}
      </p>
      {item && starter && (
        <>
          <h3>Keyword ideas</h3>
          <div className={css.terms}>
            {(ai || starter).keywords.map((word) => (
              <span key={word}>{word}</span>
            ))}
          </div>
          <p className={base.help}>
            {ai ? "AI suggestions" : "Ideas from the selected listing"}. Review
            for accuracy. No search volume estimates.
          </p>
          <button
            type="button"
            className={base.primary}
            onClick={suggest}
            disabled={
              !ready || busy || !usage || !!usage.retryAt || usage.remaining < 1
            }
          >
            {busy ? "Preparing search text…" : "Suggest with AI"}
          </button>
          <p className={base.help}>
            {!ready
              ? "Check your saved My Products selection and prices first."
              : usage?.retryAt
                ? "AI available again " +
                  new Date(usage.retryAt).toLocaleString()
                : usage
                  ? usage.remaining + " AI requests left"
                  : usage === undefined
                    ? "Checking AI allowance…"
                    : "AI allowance unavailable."}
          </p>
          <div className={css.suggestion}>
            <span>{ai ? "AI search suggestion" : "Suggested wording"}</span>
            <strong>{(ai || starter).title}</strong>
            <p>{(ai || starter).description}</p>
            <button
              type="button"
              disabled={!ready}
              onClick={() => {
                const pair = ai || starter;
                update(pair.title, pair.description);
              }}
            >
              Use suggested text
            </button>
            {ai && (
              <button type="button" onClick={() => setAi(undefined)}>
                Dismiss suggestion
              </button>
            )}
          </div>
        </>
      )}
      {message && (
        <p className={base.error} role="alert">
          {message}
        </p>
      )}
      <label>
        Search title · {title.length}/65
        <input
          value={title}
          maxLength={65}
          placeholder={item ? item.title : name}
          onChange={(e) => update(line(e.target.value), description)}
        />
      </label>
      <label>
        Search description · {description.length}/160
        <textarea
          rows={4}
          value={description}
          maxLength={160}
          placeholder={item ? item.description.slice(0, 160) : headline}
          onChange={(e) => update(title, line(e.target.value))}
        />
      </label>
      <button
        type="button"
        disabled={!title && !description}
        onClick={() => update("", "")}
      >
        Use default search text
      </button>
      <p className={base.help}>
        Search text leaves the product listing unchanged. Save your draft, then
        review and publish separately.
      </p>
    </section>
  );
}

