"use client";
import { useRef, useState } from "react";
import {
  changeVersion,
  designHistory,
} from "@/app/dropship/store-builder/history/actions";
import {
  previewVersion,
  title,
  changes,
  type Library,
  type Version,
  type Change,
} from "@/lib/store-versions";
import { money, storefrontThemes, type HostedStore } from "@/lib/hosted-store";
import type { Slug } from "@/lib/store-pages";
import { StoreCanvas } from "./StoreCanvas";
import css from "./DesignHistory.module.css";

function date(value: string) {
  return (
    new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    }).format(new Date(value)) + " UTC"
  );
}
const caption = (v: Version) =>
  "v" + v.revision + " · " + (v.label || title(v));
function Classic({ store }: { store: HostedStore }) {
  const t = storefrontThemes[store.theme];
  const list = useRef<HTMLDivElement>(null);
  const [detail, setDetail] = useState(0);
  const item = store.products.find((p) => p.index === detail);
  return (
    <div className={css.classic} style={{ background: t.bg, color: t.ink }}>
      <strong>{store.name}</strong>
      {item ? (
        <>
          <button type="button" onClick={() => setDetail(0)}>
            ← Back to collection
          </button>
          <img src={item.image!} alt={item.title} />
          <h3>{item.title}</h3>
          <p>{item.description}</p>
          <strong>{money(item.priceCents)}</strong>
        </>
      ) : (
        <>
          <div>
            <small>Discover the collection</small>
            <h3>{store.name}</h3>
            <p>{store.headline}</p>
            <button
              type="button"
              style={{ background: t.accent, color: "white" }}
              onClick={() => list.current?.scrollIntoView({ block: "nearest" })}
            >
              Browse products
            </button>
          </div>
          <div ref={list}>
            <strong>Shop the collection</strong>
            {store.products.map((p) => (
              <button
                type="button"
                key={p.index}
                onClick={() => setDetail(p.index)}
              >
                <img src={p.image!} alt={p.title} />
                <small>{p.category}</small>
                {p.title}
                <strong>{money(p.priceCents)}</strong>
              </button>
            ))}
          </div>
        </>
      )}
      <p>Catalogue only · Checkout off</p>
    </div>
  );
}
function Pane({ data, v }: { data: Library; v: Version }) {
  const store = previewVersion(data, v);
  const scroll = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<Slug | number>(0);
  const go = (next: Slug | number) => {
    setView(next);
    scroll.current?.scrollTo(0, 0);
  };
  return (
    <div
      className={css.preview}
      ref={scroll}
      tabIndex={0}
      role="region"
      aria-label={"Preview revision " + v.revision}
    >
      {store?.design ? (
        <StoreCanvas
          store={{ ...store, design: store.design }}
          onPage={go}
          onView={go}
          page={typeof view === "string" ? view : undefined}
          detail={typeof view === "number" ? view : undefined}
        />
      ) : store ? (
        <Classic store={store} />
      ) : (
        <p role="alert">This preview is unavailable. Check My Products.</p>
      )}
    </div>
  );
}

export function DesignHistory({
  initial,
}: {
  initial: Awaited<ReturnType<typeof designHistory>>;
}) {
  const [data, setData] = useState(initial.data);
  const [error, setError] = useState(initial.error || "");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(initial.data?.current.revision);
  const [right, setRight] = useState(initial.data?.past[0]?.revision);
  const [side, setSide] = useState(0);
  const [editing, setEditing] = useState<number>();
  const [name, setName] = useState("");
  const [stale, setStale] = useState(false);
  const compare = useRef<HTMLDivElement>(null);
  const all = data ? [data.current, ...data.past] : [];
  const a = all.find((v) => v.revision === left) || data?.current;
  const b = all.find((v) => v.revision === right);
  const diff = a && b ? changes(a, b) : [];
  const count = all.filter((v) => v.label).length;
  const run = async (v?: Version, op?: Change["op"]) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      let message = "";
      if (v && op && data) {
        const result = await changeVersion({
          op,
          target: v.revision,
          revision: data.current.revision,
          scope: data.scope,
          label: op === "name" ? name : "",
          previous: v.label,
        });
        if (result.error) {
          setError(result.error);
          setStale(true);
          return;
        }
        message =
          op === "restore"
            ? "Restored v" +
              v.revision +
              " to private draft v" +
              result.revision +
              ". The previous draft is available below."
            : op === "name"
              ? "Version saved."
              : "Version unpinned. It is now subject to automatic cleanup.";
      }
      const result = await designHistory();
      if (!result.data) {
        setError(result.error);
        setStale(true);
        return;
      }
      const next = result.data;
      if (
        !v ||
        op === "restore" ||
        next.current.revision !== data?.current.revision
      ) {
        setLeft(next.current.revision);
        setRight(next.past[0]?.revision);
        setSide(0);
      }
      setData(next);
      setStale(false);
      setEditing(undefined);
      setNotice(message || "History and stock refreshed.");
    } catch {
      setStale(true);
      setError(
        "Unable to confirm the latest version. Refresh history before continuing.",
      );
    } finally {
      setBusy(false);
    }
  };
  const edit = (v: Version) => {
    setEditing(v.revision);
    setName(v.label);
    setNotice("");
  };
  const disabled = busy || stale;
  return (
    <div className={css.root}>
      <a className={css.back} href="/dropship/store-builder">
        ← Store Builder
      </a>
      <header className={css.head}>
        <div>
          <h1>Design history</h1>
          <p>Compare saved designs with today’s products and prices.</p>
        </div>
        <button
          className={css.action}
          type="button"
          disabled={busy}
          onClick={() => run()}
        >
          Refresh history
        </button>
      </header>
      {busy && <p role="status">Checking your draft and My Products…</p>}
      {error && (
        <p className={css.error} role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className={css.success}>
          {notice}
        </p>
      )}
      {data && a && (
        <>
          <div className={css.status}>
            <strong>
              {data.current.name} · Draft v{data.current.revision}
            </strong>
            <span>
              {data.items.length} selected · {data.base.country} · USD
            </span>
            <span>Stock checked {date(data.checked)}</span>
            <strong>Checkout off</strong>
          </div>
          <div className={css.compare} ref={compare}>
            <div className={css.tabs}>
              {[a, b].map(
                (v, i) =>
                  v && (
                    <button
                      type="button"
                      key={i}
                      aria-pressed={side === i}
                      onClick={() => setSide(i)}
                    >
                      {i ? "B" : "A"} · v{v.revision}
                    </button>
                  ),
              )}
            </div>
            <div className={css.pair} data-single={!b}>
              {[a, b].map(
                (v, i) =>
                  v && (
                    <section
                      className={css.pane}
                      key={i}
                      data-hidden={side !== i}
                    >
                      <div className={css.toolbar}>
                        <label>
                          {i ? "B" : "A"} ·{" "}
                          {v === data.current
                            ? "Current draft"
                            : "Saved version"}
                          <select
                            aria-label={i ? "Comparison B" : "Comparison A"}
                            disabled={busy}
                            value={v.revision}
                            onChange={(e) => {
                              const revision = Number(e.target.value);
                              if (i) {
                                if (revision === left) setLeft(right);
                                setRight(revision);
                              } else {
                                if (revision === right) setRight(left);
                                setLeft(revision);
                              }
                              setNotice("");
                            }}
                          >
                            {all.map((x) => (
                              <option key={x.revision} value={x.revision}>
                                {caption(x)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <small>
                          {title(v)} · {date(v.at)}
                        </small>
                      </div>
                      <Pane key={v.revision + data.checked} data={data} v={v} />
                    </section>
                  ),
              )}
            </div>
            {b ? (
              <div className={css.summary}>
                <div>
                  <strong>
                    {diff.length ? "Differences" : "Matching designs"}
                  </strong>
                  <p>{diff.join(" · ") || "These two designs are the same."}</p>
                </div>
                {a === data.current &&
                  b !== data.current &&
                  diff.length > 0 && (
                    <button
                      type="button"
                      className={css.primary}
                      disabled={disabled || !previewVersion(data, b)}
                      onClick={() => run(b, "restore")}
                    >
                      Restore v{b.revision} to draft
                    </button>
                  )}
                {a !== data.current && (
                  <button
                    type="button"
                    className={css.action}
                    onClick={() => {
                      if (b === data.current) setRight(a.revision);
                      setLeft(data.current.revision);
                      setSide(0);
                    }}
                  >
                    Compare with current draft
                  </button>
                )}
              </div>
            ) : (
              <p>
                Save a design change in Store Builder to compare it with this
                version.
              </p>
            )}
            <p className={css.note}>
              Restoring creates a new private draft with the earlier design,
              pages and content. Products, prices, contact email and returns
              settings stay current. Your published website stays unchanged.
            </p>
          </div>
          <section className={css.list}>
            <header>
              <h2>Saved versions</h2>
              <span>{count} of 12 named</span>
            </header>
            <p>
              Keep up to 12 named designs alongside the last 12 automatic
              versions. Unpinning returns a version to automatic cleanup.
            </p>
            {all.map((v) => (
              <div key={v.revision} className={css.row}>
                <div
                  className={css.swatch}
                  style={{
                    backgroundColor:
                      v.design?.paper || storefrontThemes[v.theme].bg,
                    color: v.design?.accent || storefrontThemes[v.theme].ink,
                  }}
                >
                  Aa
                </div>
                <div className={css.info}>
                  <strong>{caption(v)}</strong>
                  <span>
                    {v === data.current
                      ? "Current draft"
                      : v.label
                        ? "Named"
                        : "Automatic"}{" "}
                    · {date(v.at)}
                  </span>
                </div>
                <div className={css.actions}>
                  {v !== data.current && (
                    <button
                      className={css.action}
                      disabled={busy}
                      type="button"
                      onClick={() => {
                        setLeft(data.current.revision);
                        setRight(v.revision);
                        setSide(1);
                        compare.current?.scrollIntoView({ block: "start" });
                      }}
                    >
                      Compare v{v.revision}
                    </button>
                  )}
                  <button
                    type="button"
                    className={css.action}
                    disabled={disabled || (!v.label && count >= 12)}
                    onClick={() => edit(v)}
                  >
                    {v.label
                      ? "Rename"
                      : v === data.current
                        ? "Save named version"
                        : "Name version"}
                  </button>
                </div>
                {editing === v.revision && (
                  <form
                    className={css.form}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!disabled && name.trim() && name.trim() !== v.label)
                        void run(v, "name");
                    }}
                  >
                    <label>
                      Version name
                      <input
                        autoFocus
                        required
                        maxLength={48}
                        placeholder="Spring collection"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                      />
                    </label>
                    <button
                      className={css.primary}
                      disabled={
                        disabled ||
                        !name.trim() ||
                        name.trim() === v.label ||
                        /[<>]/.test(name)
                      }
                    >
                      Save version
                    </button>
                    <button
                      className={css.action}
                      type="button"
                      disabled={busy}
                      onClick={() => setEditing(undefined)}
                    >
                      Cancel
                    </button>
                    {v.label && (
                      <button
                        type="button"
                        disabled={disabled}
                        className={css.action}
                        onClick={() => run(v, "unpin")}
                      >
                        Unpin
                      </button>
                    )}
                  </form>
                )}
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
