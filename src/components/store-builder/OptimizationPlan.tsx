"use client";
import { useState } from "react";
import type { PageUsage } from "@/lib/store-pages";
import { type Stats, tip } from "@/lib/store-traffic";
import { storeAdvice } from "@/app/dropship/store-builder/content-actions";
import {
  areas,
  buildExperiment,
  compareTraffic,
  evidence,
  matchesBaseline,
  type Area,
  type Plan,
} from "@/lib/store-optimization";
import { OptimizationReview } from "./OptimizationReview";
import css from "./OptimizationPlan.module.css";

function Comparison({ stats }: { stats: Stats }) {
  const { previous, recent, size } = compareTraffic(stats);
  return (
    <details className={css.comparison}>
      <summary>Compare completed periods · {size} days each</summary>
      {previous && recent ? (
        <>
          <div className={css.periods}>
            {[previous, recent].map((period, i) => (
              <div key={period.range}>
                <strong>
                  {i ? "Latest" : "Earlier"} · {period.range}
                </strong>
                <p>
                  {period.views} page views · {period.details} product views
                </p>
                <p>{period.visits} estimated visits</p>
                <p>Engagement · {period.engagement}</p>
              </div>
            ))}
          </div>
          <p>
            Today is excluded. Totals describe store traffic and cannot prove a
            change caused the difference.
          </p>
        </>
      ) : (
        <p>
          Waiting for two complete {size}-day periods with tracking from the
          start, at least ten views and two active days in each. Today is
          excluded. All dates use UTC.
        </p>
      )}
    </details>
  );
}
export function OptimizationPlan({
  stats,
  usage,
  check,
}: {
  stats: Stats;
  usage?: PageUsage | null;
  check: () => void;
}) {
  const { picks, sparse, sum, active } = evidence(stats);
  const [plan, setPlan] = useState<Plan>();
  const [area, setArea] = useState<Area>(picks.first);
  const [index, setIndex] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState("");
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState("");
  const enabled =
    !!sum.views &&
    !!stats.products.length &&
    !!usage?.remaining &&
    !usage.retryAt &&
    !waiting &&
    !plan;
  const select = (a: Area) => {
    setArea(a);
    setShow(false);
    setCopied("");
  };
  const ask = async () => {
    if (!enabled) return;
    setWaiting(true);
    setError("");
    try {
      const r = await storeAdvice(stats.days);
      if ("error" in r) setError(r.error || "No AI plan available.");
      else if (!matchesBaseline(stats, r.baseline))
        setError(
          "Traffic changed. Refresh analytics to review the latest counts.",
        );
      else {
        setPlan(r.plan);
        select(r.plan.first);
      }
    } catch {
      setError("Unable to get a plan. Try again later.");
    } finally {
      setWaiting(false);
      check();
    }
  };
  const test = buildExperiment(stats, area, index, plan);
  const focus = plan?.first ?? picks.first;
  const product = stats.products[index];
  if (!test)
    return (
      <p>
        Optimization needs a published dropshipping item that is still selected
        in My Products.
      </p>
    );
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(test.brief);
      setCopied("Experiment copied.");
    } catch {
      setShow(true);
      setCopied("Select and copy the brief below.");
    }
  };
  return (
    <section className={css.plan} aria-label="Store optimization">
      <div className={css.heading}>
        <h3>Store optimization</h3>
        <span>{plan ? "AI plan" : "Rule-based plan"}</span>
      </div>
      <p>
        {sparse
          ? "Early data · " +
            active +
            " active " +
            (active === 1 ? "day" : "days") +
            ". "
          : ""}
        {sparse && sum.views
          ? "Collect more views before drawing conclusions."
          : tip(stats)}
      </p>
      <div className={css.actions}>
        <button
          type="button"
          className={css.ai}
          disabled={!enabled}
          onClick={ask}
        >
          {waiting
            ? "Preparing plan…"
            : plan
              ? "AI plan ready"
              : "Get AI recommendations"}
        </button>
        <span>
          {plan
            ? "Generated from aggregate counts only."
            : !sum.views
              ? "AI suggestions need public page views."
              : usage?.retryAt
                ? "AI available again " +
                  new Date(usage.retryAt).toLocaleString()
                : usage
                  ? usage.remaining +
                    " AI requests left. Only aggregate counts are used."
                  : usage === null
                    ? "AI allowance unavailable. Refresh to retry."
                    : "Checking AI allowance…"}
        </span>
      </div>
      {error && (
        <p role="alert">{error} You can still use the rule-based plan.</p>
      )}
      <div className={css.options} role="group" aria-label="Optimization focus">
        {(Object.keys(areas) as Area[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={area === k}
            onClick={() => select(k)}
          >
            {areas[k]}
            {focus === k && <small>Suggested first</small>}
          </button>
        ))}
      </div>
      <article className={css.card}>
        <div aria-live="polite">
          <h4>{test.title}</h4>
          {test.notes && <p className={css.reason}>{test.notes}</p>}
        </div>
        {area !== "homepage" &&
          (stats.products.length === 1 ? (
            <p>
              <strong>Selected item</strong> · {product.title}
            </p>
          ) : (
            <label>
              Selected item
              <select
                value={index}
                onChange={(e) => {
                  setIndex(Number(e.target.value));
                  select(area);
                }}
              >
                {stats.products.map((item, i) => (
                  <option value={i} key={i}>
                    {i + 1}. {item.title}
                  </option>
                ))}
              </select>
            </label>
          ))}
        <div className={css.grid}>
          <div>
            <strong>Try one change</strong>
            <p>{test.change}</p>
            <p>{test.review}</p>
            <span className={css.path}>Website editor → {test.tool}</span>
          </div>
          <div>
            <strong>{test.metric}</strong>
            <b>{test.baseline}</b>
            <span>{test.range}</span>
            <p>{test.context}</p>
            <p>{test.measure}</p>
          </div>
        </div>
        <div className={css.actions}>
          <OptimizationReview
            title={product.title}
            tactic={
              area === "homepage"
                ? (plan ?? picks).layout
                : area === "product"
                  ? (plan ?? picks).description
                  : (plan ?? picks).channel
            }
            usage={usage}
            check={check}
            disabled={waiting}
          />
          <button type="button" onClick={copy}>
            Copy experiment
          </button>
          <button
            type="button"
            aria-expanded={show}
            onClick={() => {
              setShow(!show);
              setCopied("");
            }}
          >
            {show ? "Hide brief" : "Review brief"}
          </button>
          <span role="status">{copied}</span>
        </div>
        {show && (
          <textarea
            aria-label="Experiment brief"
            readOnly
            rows={10}
            value={test.brief}
            onFocus={(e) => e.target.select()}
          />
        )}
      </article>
      <p>
        Preview each change before approving a private save. Nothing publishes
        or posts automatically.
      </p>
      <Comparison stats={stats} />
    </section>
  );
}
