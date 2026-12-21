"use client";
import { useState, useRef, useEffect } from "react";
import { ParcelPrices, type LiveBox } from "./parcel-prices";
import styles from "./global-rates.module.css";

export type RateCell = {
  iso: string;
  grams: number;
  battery: boolean;
  zoned: boolean;
  minor: number;
  days: string;
};
type Listing = { source: string; week: string | null; rows: RateCell[] };
const weights = [100, 250, 500, 1000, 2000, 5000];
const name = new Intl.DisplayNames(["en"], { type: "region" });
const flag = (code: string) =>
  Array.from(code, (c) => String.fromCodePoint(127397 + c.charCodeAt(0))).join(
    "",
  );
const label = (g: number) => (g < 1000 ? g + " g" : g / 1000 + " kg");
export function GlobalRates({
  destinations,
  preview,
  select,
}: {
  destinations: string[];
  preview?: Listing;
  select?: (
    iso: string,
    grams: number,
    battery: boolean,
    box?: LiveBox,
  ) => void;
}) {
  const [listing, loaded] = useState<Listing | undefined>(preview);
  const [query, find] = useState("");
  const [battery, setBattery] = useState(false);
  const [sort, rank] = useState(0);
  const [notice, say] = useState("");
  const [limit, more] = useState(12);
  const lock = useRef(false);
  const live = useRef<HTMLDivElement>(null);
  const [choice, prefill] = useState<{ box: Partial<LiveBox>; id: number }>({
    box: {},
    id: 0,
  });
  const panelRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (preview) return;
    const reveal = () => {
      if (location.hash === "#global-rates" && panelRef.current)
        panelRef.current.open = true;
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, [preview]);
  async function load() {
    if (lock.current || preview) return;
    lock.current = true;
    loaded(undefined);
    say("Checking published prices…");
    try {
      const r = await fetch("/api/v1/global-rates", {
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) {
        say(
          r.status === 429
            ? "Please wait a minute and try again."
            : "Published prices are unavailable. You can still check live prices above.",
        );
        return;
      }
      const result = await r.json();
      if (!Array.isArray(result.rows)) throw Error();
      loaded(result);
      say("");
    } catch {
      say(
        "Published prices are unavailable. You can still check live prices above.",
      );
    } finally {
      lock.current = false;
    }
  }
  const prices = new Map(
    listing?.rows
      .filter((x) => x.battery === battery)
      .map((x) => [x.iso + "-" + x.grams, x]),
  );
  const rows = destinations.map((iso) => ({
    iso,
    title: name.of(iso) ?? iso,
    rates: weights.map((g) => prices.get(iso + "-" + g)),
  }));
  const q = query.toLowerCase().trim();
  const visible = rows
    .filter(
      (x) =>
        (
          x.iso +
          " " +
          x.title +
          " " +
          (x.iso === "AE"
            ? "UAE"
            : x.iso === "US"
              ? "USA"
              : x.iso === "GB"
                ? "UK"
                : "")
        )
          .toLowerCase()
          .includes(q) &&
        (q || x.rates.some(Boolean)),
    )
    .sort(
      (a, b) =>
        (sort
          ? (a.rates[weights.indexOf(sort)]?.minor ?? Infinity) -
            (b.rates[weights.indexOf(sort)]?.minor ?? Infinity)
          : 0) || a.title.localeCompare(b.title, "en"),
    );
  function pick(iso: string, g: number, box?: LiveBox) {
    const hasBattery = box?.battery ?? battery;
    if (select) {
      select(iso, g, hasBattery, box);
      return;
    }
    const target = document.getElementById("estimate");
    const panel = target?.closest("details");
    if (panel) panel.open = true;
    window.dispatchEvent(
      new CustomEvent("octopus:rate-choice", {
        detail: { iso, grams: g, battery: hasBattery, box },
      }),
    );
    target?.scrollIntoView({ block: "start" });
  }
  return (
    <details
      ref={panelRef}
      className={styles.widget}
      id={preview ? undefined : "global-rates"}
      open={preview ? true : undefined}
      onToggle={(e) => {
        if (e.currentTarget.open && !preview) void load();
      }}
    >
      <summary>
        <span>
          {preview
            ? "Review selling prices"
            : "Global shipping rates · Live quotes"}
        </span>
        <small>Foshan, China · USD per parcel</small>
      </summary>
      <div className={styles.body}>
        {!preview && (
          <div ref={live} style={{ width: "100%", scrollMarginTop: 110 }}>
            <ParcelPrices
              key={choice.id}
              destinations={destinations}
              initial={choice.box}
              endpoint={
                select ? "/api/shipping-trial" : "/api/v1/parcel-estimate"
              }
              transfer={(box) => pick(box.country, box.weightG, box)}
            />
          </div>
        )}
        <strong>
          {preview ? "Selling price review" : "Published starting prices"}
        </strong>
        <p>
          Compare starting prices by weight. Final charges depend on packed
          size, postal zone and any applicable taxes or fees.
          {!preview && " Select a price to check the current live rate."}
        </p>
        {notice && <p role="status">{notice}</p>}
        {listing && (
          <>
            <div className={styles.controls}>
              <label>
                Destination
                <input
                  type="search"
                  placeholder="Search country or code"
                  value={query}
                  onChange={(e) => {
                    find(e.target.value);
                    more(12);
                  }}
                />
              </label>
              <label>
                Contents
                <select
                  value={battery ? "battery" : "general"}
                  onChange={(e) => {
                    setBattery(e.target.value === "battery");
                    more(12);
                  }}
                >
                  <option value="general">General goods</option>
                  <option value="battery">With battery</option>
                </select>
              </label>
              <label>
                Sort by
                <select value={sort} onChange={(e) => rank(+e.target.value)}>
                  <option value={0}>Country name</option>
                  {weights.map((g) => (
                    <option value={g} key={g}>
                      {label(g)} · lowest price
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p>
              <strong>
                {rows.filter((x) => x.rates.some(Boolean)).length} priced{" "}
                {rows.filter((x) => x.rates.some(Boolean)).length === 1
                  ? "destination"
                  : "destinations"}
              </strong>{" "}
              · {listing.week ? "Week of " + listing.week : "Published rates"} ·
              A dash means no published price.
            </p>
            {!!visible.length && (
              <div className={styles.list}>
                <div className={styles.labels}>
                  <b>Destination</b>
                  {weights.map((g) => (
                    <b key={g}>{label(g)}</b>
                  ))}
                </div>
                {visible.slice(0, limit).map((x) => (
                  <div className={styles.line} key={x.iso}>
                    <strong>
                      {flag(x.iso)} {x.title}
                    </strong>
                    {x.rates.map((r, i) => (
                      <div key={weights[i]}>
                        <span>{label(weights[i])}</span>
                        {r ? (
                          <>
                            <button
                              type="button"
                              disabled={!!preview}
                              onClick={() => {
                                prefill((c) => ({
                                  box: {
                                    country: x.iso,
                                    weightG: r.grams,
                                    battery: r.battery,
                                  },
                                  id: c.id + 1,
                                }));
                                live.current?.scrollIntoView({
                                  block: "start",
                                });
                              }}
                              aria-label={
                                x.title +
                                " " +
                                label(r.grams) +
                                " USD " +
                                (r.minor / 100).toFixed(2)
                              }
                            >
                              ${(r.minor / 100).toFixed(2)}
                            </button>
                            <small>
                              {r.zoned ? "By zone · " : ""}
                              {r.days ? r.days + " days" : "Time varies"}
                            </small>
                          </>
                        ) : (
                          <small>—</small>
                        )}
                      </div>
                    ))}
                    {!x.rates.some(Boolean) && (
                      <em>No published rate for these goods.</em>
                    )}
                  </div>
                ))}
              </div>
            )}
            {!visible.length && (
              <p>
                {query
                  ? "No matching destination."
                  : "No published prices for these goods yet. Check live prices above."}
              </p>
            )}
            {visible.length > limit && (
              <button type="button" onClick={() => more(limit + 25)}>
                Show more destinations
              </button>
            )}
          </>
        )}
        {!preview && (
          <button type="button" onClick={() => void load()}>
            Refresh rates
          </button>
        )}
      </div>
    </details>
  );
}
