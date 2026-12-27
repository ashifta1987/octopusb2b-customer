"use client";
import { useState, useEffect } from "react";
import { loadInsights } from "@/app/dropship/store-builder/insight-actions";
import {
  pageAllowance,
  storeAdvice,
} from "@/app/dropship/store-builder/content-actions";
import {
  summarize,
  sources,
  tip,
  type Source,
  type Stats,
} from "@/lib/store-traffic";
import type { PageUsage } from "@/lib/store-pages";
import css from "./StoreInsights.module.css";

const n = (x: number) => x.toLocaleString("en-GB");
const percent = (x: number, y: number) =>
  y ? Math.round((100 * x) / y) + "%" : "—";
const label = (x: number, word: string) =>
  n(x) + " " + word + (x === 1 ? "" : "s");
const date = (s: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  }).format(new Date(s + "T00:00:00Z"));
function Report({
  stats,
  usage,
  check,
}: {
  stats: Stats;
  usage?: PageUsage | null;
  check: () => void;
}) {
  const { series, products } = stats;
  const sum = summarize(series);
  const max = Math.max(1, ...series.map((d) => d.views));
  const [metric, setMetric] = useState<"views" | "visits" | "details">("views");
  const peak =
    metric === "views" ? max : Math.max(1, ...series.map((d) => d[metric]));
  const [day, setDay] = useState(series.length - 1);
  const [advice, setAdvice] = useState<string[]>([]);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState("");
  const chosen = series[day];
  const channels = (Object.keys(sources) as Source[]).sort(
    (a, b) => stats.sources[b] - stats.sources[a],
  );
  const ask = async () => {
    if (waiting || !sum.views || !usage?.remaining) return;
    setWaiting(true);
    setError("");
    try {
      const result = await storeAdvice(stats.days);
      if ("error" in result)
        setError(result.error || "Recommendations unavailable.");
      else if (result.views !== sum.views)
        setError(
          "Your traffic changed. Refresh the dashboard before requesting more advice.",
        );
      else setAdvice(result.points);
    } catch {
      setError("Unable to get suggestions. Please try again.");
    } finally {
      setWaiting(false);
      check();
    }
  };
  return (
    <>
      <div className={css.stats}>
        {[
          ["Estimated visits", n(sum.visits)],
          ["Page views", n(sum.views)],
          ["Product views", n(sum.details)],
          ["Engagement", percent(sum.engaged, sum.views)],
        ].map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <section className={css.chart}>
        <div className={css.row}>
          <h3>Daily traffic</h3>
          <select
            aria-label="Chart metric"
            value={metric}
            onChange={(e) => setMetric(e.target.value as typeof metric)}
          >
            <option value="views">Page views</option>
            <option value="visits">Estimated visits</option>
            <option value="details">Product views</option>
          </select>
        </div>
        {sum.views ? (
          <>
            <p className={css.legend} aria-live="polite">
              {date(chosen.day)} · {label(chosen.views, "view")} ·{" "}
              {label(chosen.visits, "visit")} ·{" "}
              {label(chosen.details, "product view")}
            </p>
            <div
              className={css.bars}
              aria-label="Daily totals"
              style={{ gap: stats.days === 7 ? 8 : stats.days === 30 ? 3 : 1 }}
            >
              {series.map((d, i) => (
                <button
                  type="button"
                  key={d.day}
                  tabIndex={day === i ? 0 : -1}
                  aria-pressed={day === i}
                  title={date(d.day) + " · " + d[metric]}
                  aria-label={date(d.day) + " · " + d[metric]}
                  onFocus={() => setDay(i)}
                  onClick={() => setDay(i)}
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse") setDay(i);
                  }}
                  onKeyDown={(e) => {
                    if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
                      e.preventDefault();
                      const j = Math.min(
                        series.length - 1,
                        Math.max(0, i + (e.key === "ArrowRight" ? 1 : -1)),
                      );
                      (
                        e.currentTarget.parentElement?.children[
                          j
                        ] as HTMLElement
                      )?.focus();
                    }
                  }}
                >
                  <i
                    style={{
                      height: d[metric]
                        ? Math.max(3, (d[metric] / peak) * 100) + "%"
                        : "0",
                    }}
                  />
                </button>
              ))}
            </div>
            <div className={css.range}>
              <span>{date(series[0].day)}</span>
              <span>{date(series.at(-1)!.day)} · UTC</span>
            </div>
            <input
              className={css.slider}
              aria-label="Inspect day"
              type="range"
              min="0"
              max={series.length - 1}
              value={day}
              aria-valuetext={date(chosen.day)}
              onChange={(e) => setDay(Number(e.target.value))}
            />
          </>
        ) : (
          <p className={css.empty}>
            No public views recorded in this period. Tracking starts with the
            first visible visit after analytics went live.
          </p>
        )}
      </section>
      <div className={css.split}>
        <section>
          <h3>Traffic sources</h3>
          {channels.map((k) => (
            <div key={k} className={css.source}>
              <span>{sources[k]}</span>
              <b>{n(stats.sources[k])}</b>
              <div>
                <i
                  style={{
                    width:
                      (sum.visits ? (100 * stats.sources[k]) / sum.visits : 0) +
                      "%",
                  }}
                />
              </div>
            </div>
          ))}
        </section>
        <section>
          <h3>Product views</h3>
          {products.length ? (
            products.map((p, i) => (
              <div className={css.product} key={i}>
                <strong>{p.title}</strong>
                <span>
                  {label(p.views, "view")} ·{" "}
                  {p.views
                    ? percent(p.engaged, p.views) + " engaged"
                    : "No activity yet"}
                </span>
              </div>
            ))
          ) : (
            <p>No eligible public product matched.</p>
          )}
          <p>
            Only currently published items still available in My Products are
            included.
          </p>
        </section>
      </div>
      <section className={css.advice}>
        <h3>What to try next</h3>
        <p>{tip(stats)}</p>
        {advice.map((text, i) => (
          <div key={i}>
            <b>{["Homepage", "Product page", "Reach"][i]}</b>
            <p>{text}</p>
          </div>
        ))}
        <button
          type="button"
          disabled={
            !sum.views ||
            !usage?.remaining ||
            !!usage.retryAt ||
            waiting ||
            !!advice.length
          }
          onClick={ask}
        >
          {waiting ? "Preparing suggestions…" : "Get AI recommendations"}
        </button>
        <p>
          {usage?.retryAt
            ? "AI available again " + new Date(usage.retryAt).toLocaleString()
            : !sum.views
              ? "AI suggestions need public page views."
              : usage
                ? usage.remaining +
                  " AI requests left. Only aggregate counts are used."
                : usage === null
                  ? "AI allowance unavailable. Refresh to retry."
                  : "Checking AI allowance…"}
        </p>
        {error && <p role="alert">{error}</p>}
      </section>
      <details>
        <summary>How the numbers work</summary>
        <p>
          Estimated visits count entries from outside the store, including
          direct visits. They do not identify unique people. Repeat visits,
          missing referrers and blocked requests can affect totals.
        </p>
        <p>
          Engagement is the share of counted pages with ten seconds of
          visibility or a link or control click. A page is counted once when
          engaged, hidden or left. Private previews are excluded. No analytics
          cookies or visitor IDs are used.
        </p>
        <p>
          Reporting days use UTC. Counts begin when measurement starts. Earlier
          days have no recorded activity.
        </p>
      </details>
    </>
  );
}
export function StoreInsights() {
  const [open, setOpen] = useState(false);
  const [span, setSpan] = useState(7);
  const [refresh, setRefresh] = useState(0);
  const [allowance, setAllowance] = useState(0);
  const [usage, setUsage] = useState<PageUsage | null>();
  const [state, setState] =
    useState<Awaited<ReturnType<typeof loadInsights>>>();
  useEffect(() => {
    if (!open) return;
    let active = true;
    setState(undefined);
    loadInsights(span)
      .then((r) => {
        if (active) setState(r);
      })
      .catch(() => {
        if (active)
          setState({ error: "Could not load analytics. Please refresh." });
      });
    return () => {
      active = false;
    };
  }, [span, refresh, open]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setUsage(undefined);
    pageAllowance()
      .then((u) => {
        if (active) setUsage(u);
      })
      .catch(() => {
        if (active) setUsage(null);
      });
    return () => {
      active = false;
    };
  }, [open, refresh, allowance]);
  return (
    <section className={css.box} aria-label="Store analytics">
      <button
        type="button"
        className={css.trigger}
        aria-expanded={open}
        onClick={() => {
          setState(undefined);
          setOpen(!open);
        }}
      >
        <svg
          width="22"
          height="22"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          viewBox="0 0 24 24"
        >
          <path d="M3 3v18h18M8 16v-5m5 5V5m5 11V8" />
        </svg>
        <strong>Store analytics</strong>
        <span>
          {open ? "Collapse" : "View report"} {open ? "−" : "+"}
        </span>
      </button>
      {open && (
        <div className={css.body}>
          <div className={css.row}>
            <div
              className={css.period}
              role="group"
              aria-label="Reporting period"
            >
              {[7, 30, 90].map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={d === span}
                  onClick={() => {
                    if (d !== span) {
                      setState(undefined);
                      setSpan(d);
                    }
                  }}
                >
                  {d} days
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={!state}
              onClick={() => {
                setState(undefined);
                setRefresh((n) => n + 1);
              }}
            >
              Refresh analytics
            </button>
          </div>
          {!state ? (
            <p role="status">Loading public store traffic…</p>
          ) : "error" in state ? (
            <p role="status">{state.error}</p>
          ) : (
            <Report
              key={span + "-" + refresh}
              stats={state}
              usage={usage}
              check={() => setAllowance((a) => a + 1)}
            />
          )}
        </div>
      )}
    </section>
  );
}
