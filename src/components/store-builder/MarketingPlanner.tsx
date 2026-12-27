"use client";
import { useEffect, useState, useRef, useMemo } from "react";
import {
  planner,
  type Context,
} from "@/app/dropship/store-builder/planner-actions";
import {
  channels,
  day,
  exportPlan,
  formatDay,
  readPosts,
  schedule,
  seasons,
  sequence,
  starterSeries,
  type Season,
  type Post,
} from "@/lib/promotion-calendar";
import { motifs, type Selection } from "@/lib/store-campaign";
import { styles } from "@/lib/studio-content";
import { MarketingArt } from "./MarketingArt";
import { SocialCaption } from "./CampaignKit";
import type { Draft } from "@/lib/store-builder";
import type { PageUsage } from "@/lib/store-pages";
import type { HostedItem } from "@/lib/hosted-store";
import type { Design } from "@/lib/store-design";
import type { Kit } from "@/lib/brand-kit";
import css from "./Planner.module.css";
import base from "./Studio.module.css";
type Props = {
  draft: Draft;
  item: HostedItem & { id: string };
  selection?: Selection;
  kit?: Kit;
  design: Design;
  logo: string;
  name: string;
  usage?: PageUsage | null;
  lock: (v: boolean) => void;
  refresh: () => void;
  transfer: (post: Post, ai: boolean) => void;
};
function today() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
function saveFile(content: string, season: Season, kind: "csv" | "ics") {
  const url = URL.createObjectURL(
    new Blob([content], {
      type:
        kind === "csv"
          ? "text/csv;charset=utf-8"
          : "text/calendar;charset=utf-8",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = season.toLowerCase().replaceAll(" ", "-") + "-calendar." + kind;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
export function MarketingPlanner({
  draft,
  item,
  selection,
  kit,
  design,
  logo,
  name,
  usage,
  lock,
  refresh,
  transfer,
}: Props) {
  const [season, setSeason] = useState<Season>("Everyday");
  const [start, setStart] = useState(today);
  const [days, setDays] = useState(7);
  const [brief, setBrief] = useState("");
  const [posts, setPosts] = useState<Post[]>([]);
  const [source, setSource] = useState("");
  const [changed, setChanged] = useState(false);
  const [version, setVersion] = useState(0);
  const [owner, setOwner] = useState("");
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const [replace, setReplace] = useState(false);
  const calendar = useRef<HTMLDivElement>(null);
  const { id: product, title, image, priceCents } = item;
  const ctx: Context = {
    draft,
    product,
    selection,
    season,
    seen: { title, image, priceCents },
  };
  const post = posts[index];
  const promo = useMemo(
    () =>
      post
        ? {
            heading: post.heading,
            label: post.label,
            style: post.style,
            product,
          }
        : undefined,
    [post, product],
  );
  const valid = readPosts(posts);
  const dates = !!day(start) && !!day(day(start, days - 1));
  const busy = loading || !!running;
  const reopen = () =>
    !changed || window.confirm("Discard unsaved changes to this calendar?");
  useEffect(() => {
    let active = true;
    setOwner("");
    setVersion(0);
    setChanged(false);
    setReplace(false);
    setLoading(true);
    setPosts([]);
    setIndex(0);
    setNotice("");
    setError("");
    planner(ctx, { op: "load" })
      .then((r) => {
        if (!active) return;
        if ("error" in r) {
          setError(r.error);
          return;
        }
        setOwner(r.owner);
        setVersion(r.version ?? 0);
        if (r.posts) {
          setPosts(r.posts);
          setStart(r.posts[0].date);
          const span =
            (Date.parse(r.posts[3].date) - Date.parse(r.posts[0].date)) /
              86400000 +
            1;
          if ([7, 14, 28].includes(span)) setDays(span);
          setSource("Saved calendar");
        }
      })
      .catch(() => {
        if (active) setError("Could not load the selected calendar.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // Object identities change when the editor locks. Use the actual selection and saved draft.
  }, [
    draft,
    product,
    title,
    image,
    priceCents,
    season,
    selection?.owner,
    selection?.slot,
    selection?.version,
    reload,
  ]);
  const update = (patch: Partial<Post>) => {
    setPosts((rows) =>
      rows.map((p, i) => (i === index ? { ...p, ...patch } : p)),
    );
    setChanged(true);
    setNotice("");
    setError("");
  };
  const run = async (action: string, work: () => Promise<boolean>) => {
    if (busy || !owner) return false;
    setError("");
    setNotice("");
    setRunning(action);
    lock(true);
    try {
      return await work();
    } catch {
      setError("Could not finish. Check the listing and try again.");
      return false;
    } finally {
      setRunning("");
      lock(false);
    }
  };
  async function verify() {
    const result = await planner(ctx, { op: "check", owner });
    if ("error" in result) {
      setError(result.error);
      return false;
    }
    return true;
  }
  async function create(ai: boolean) {
    if (
      !dates ||
      (posts.length &&
        !window.confirm(
          "Replace the working calendar? The saved version stays unchanged until you save.",
        ))
    )
      return;
    await run(
      ai ? "Writing four posts…" : "Checking My Products…",
      async () => {
        let rows: Post[] | undefined;
        if (ai) {
          const result = await planner(ctx, {
            op: "generate",
            owner,
            start,
            days,
            brief:
              brief.trim() ||
              "Create a coordinated seasonal series that invites customers to browse.",
          });
          if ("error" in result) {
            setError(result.error);
            return false;
          }
          rows = result.posts;
        } else {
          if (!(await verify())) return false;
          rows = schedule(start, days, starterSeries(season, item));
        }
        if (!rows) {
          setError("Check your dates and campaign wording.");
          return false;
        }
        setPosts(rows);
        setChanged(true);
        setReplace(false);
        setSource(ai ? "AI-assisted" : "Seasonal template");
        setIndex(0);
        return true;
      },
    );
    if (ai) refresh();
  }
  async function save() {
    if (!valid || !changed || (version > 0 && !replace)) return;
    await run("Saving calendar…", async () => {
      const result = await planner(ctx, {
        op: "save",
        owner,
        version,
        posts: valid,
      });
      if ("error" in result) {
        setError(result.error);
        return false;
      }
      setPosts(valid);
      setVersion(result.version!);
      setChanged(false);
      setReplace(false);
      setNotice("Saved privately in My Account. Nothing was posted.");
      return true;
    });
  }
  const download = (kind: "ics" | "csv") =>
    run("Verifying selection…", async () => {
      if (!valid || !(await verify())) return false;
      saveFile(exportPlan(valid, season, title, kind), season, kind);
      setNotice(
        kind === "ics"
          ? "Calendar file prepared. Import it once to avoid duplicate events."
          : "CSV prepared for download.",
      );
      return true;
    });
  useEffect(() => {
    if (changed && posts.length && index === 0)
      calendar.current?.scrollIntoView({ block: "nearest" });
  }, [source]);
  return (
    <section aria-label="Seasonal campaign planner" className={css.planner}>
      <div className={css.note}>
        Plan four posts for one selected product. Dates are all-day reminders.
        Only you decide when to publish.
      </div>
      <label>
        Season or occasion
        <select
          disabled={!!running}
          value={season}
          onChange={(e) => {
            if (reopen()) {
              setSeason(e.target.value as Season);
              setStart(today());
              setBrief("");
            }
          }}
        >
          {seasons.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      <div className={css.pair}>
        <label>
          Start date
          <input
            type="date"
            min="2000-01-01"
            max="2099-12-31"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label>
          Duration
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {[7, 14, 28].map((n) => (
              <option key={n} value={n}>
                {n} days
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Campaign direction
        <textarea
          rows={2}
          maxLength={130}
          placeholder="A quiet morning routine, warm and inviting"
          value={brief}
          onChange={(e) => setBrief(e.target.value.replace(/\s/g, " "))}
        />
      </label>
      <button
        type="button"
        className={base.primary}
        disabled={
          busy ||
          !owner ||
          !dates ||
          !usage ||
          !!usage.retryAt ||
          usage.remaining < 1 ||
          !!(brief.trim() && brief.trim().length < 3)
        }
        onClick={() => create(true)}
      >
        Generate AI calendar
      </button>
      <p>
        {!dates
          ? "Select a valid start date."
          : usage?.retryAt
            ? "AI available again " + new Date(usage.retryAt).toLocaleString()
            : usage
              ? "One AI request for all four posts · " +
                usage.remaining +
                " left"
              : usage === undefined
                ? "Checking AI allowance…"
                : "Allowance unavailable. Use a template."}
      </p>
      <div className={css.pair}>
        <button
          type="button"
          disabled={busy || !owner || !dates}
          onClick={() => create(false)}
        >
          Use template
        </button>
        <button type="button" onClick={refresh}>
          Refresh allowance
        </button>
      </div>
      {loading && <p role="status">Checking saved calendar…</p>}
      {running && <p role="status">{running}</p>}
      {error && (
        <p className={base.error} role="alert">
          {error}
        </p>
      )}
      {!post && !loading && (
        <p>
          {owner
            ? "No saved calendar for this product and occasion. Choose a start date, then generate a plan or use a template."
            : "Check the selected product, current stock and account."}
        </p>
      )}
      {post && (
        <div className={css.agenda} ref={calendar}>
          <header>
            <strong>{season}</strong>
            <span>
              {source} · {changed ? "Unsaved" : "Saved"}
            </span>
          </header>
          <p>
            Choose a date below to edit the post. Save before changing product,
            kit or tab.
          </p>
          <div className={css.timeline} aria-label="Campaign calendar">
            {posts.map((entry, i) => (
              <button
                type="button"
                key={i}
                onClick={() => setIndex(i)}
                aria-pressed={i === index}
              >
                <span>{formatDay(entry.date)}</span>
                <span>
                  <b>{channels[entry.channel].name}</b>
                  <small>{entry.heading}</small>
                </span>
              </button>
            ))}
          </div>
          <div className={css.pair}>
            <label>
              Post date
              <input
                type="date"
                value={post.date}
                onChange={(e) => update({ date: e.target.value })}
              />
            </label>
            <label>
              Channel
              <select
                value={post.channel}
                onChange={(e) =>
                  update({ channel: e.target.value as Post["channel"] })
                }
              >
                {sequence.map((c) => (
                  <option value={c} key={c}>
                    {channels[c].name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Post headline
            <input
              value={post.heading}
              maxLength={64}
              onChange={(e) => update({ heading: e.target.value })}
            />
          </label>
          <label>
            Post label
            <input
              value={post.label}
              maxLength={30}
              onChange={(e) => update({ label: e.target.value })}
            />
          </label>
          <label>
            Caption
            <textarea
              rows={4}
              value={post.caption}
              maxLength={220}
              onChange={(e) =>
                update({ caption: e.target.value.replace(/\s/g, " ") })
              }
            />
          </label>
          <div className={css.pair}>
            <label>
              Layout
              <select
                value={post.style}
                onChange={(e) =>
                  update({ style: e.target.value as Post["style"] })
                }
              >
                {styles.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Motif
              <select
                value={post.motif}
                onChange={(e) =>
                  update({ motif: e.target.value as Post["motif"] })
                }
              >
                {Object.entries(motifs).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!valid && (
            <p role="alert" className={base.error}>
              Keep four dates in order. Complete each field without prices,
              digits, links, sales or shipping claims.
            </p>
          )}
          {version > 0 && changed && (
            <label className={base.check}>
              <input
                type="checkbox"
                checked={replace}
                onChange={(e) => setReplace(e.target.checked)}
              />
              Replace the saved {season} calendar for this product
            </label>
          )}
          <button
            type="button"
            className={base.primary}
            disabled={!valid || !changed || busy || (!!version && !replace)}
            onClick={save}
          >
            Save calendar
          </button>
          <p>
            One private calendar per product and occasion. Artwork uses your
            current branding selection.
          </p>
          <div className={css.pair}>
            <button
              disabled={!valid || busy}
              type="button"
              onClick={() => download("ics")}
            >
              Download .ics
            </button>
            <button
              disabled={!valid || busy}
              type="button"
              onClick={() => download("csv")}
            >
              Download CSV
            </button>
          </div>
          {notice && (
            <p className={css.note} role="status">
              {notice}
            </p>
          )}
          {error && (
            <p className={base.error} role="alert">
              {error}
            </p>
          )}
          {valid && promo && (
            <>
              <SocialCaption key={post.caption} caption={post.caption} />
              <MarketingArt
                key={index + post.channel}
                initialFormat={channels[post.channel].format}
                item={item}
                kit={kit}
                motif={post.motif}
                brand={name}
                logo={logo}
                design={design}
                promo={promo}
                market={draft.country}
                verify={() => run("Checking stock…", verify)}
              />
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run("Checking selection…", async () => {
                    if (!reopen() || !(await verify())) return false;
                    transfer(valid[index], source === "AI-assisted");
                    return true;
                  })
                }
              >
                Open in banner editor
              </button>
            </>
          )}
        </div>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          if (reopen()) setReload((n) => n + 1);
        }}
      >
        Reload saved calendar
      </button>
    </section>
  );
}
