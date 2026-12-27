"use client";
import { useRef, useState, type CSSProperties } from "react";
import { StoreCanvas } from "./StoreCanvas";
import {
  defaults,
  restyle,
  readDesign,
  styleVars,
  themes,
  type Design,
  type Preset,
} from "@/lib/store-design";
import type { HostedItem, HostedStore } from "@/lib/hosted-store";
import type { Draft, StoreProduct } from "@/lib/store-builder";
import { suggestDesign } from "@/app/dropship/store-builder/hosted-actions";
import css from "./Studio.module.css";

type Changes = { name: string; headline: string; design: Design };
type History = { now: Changes; past: Changes[]; future: Changes[] };
type Props = {
  draft: Draft;
  products: StoreProduct[];
  canEdit: boolean;
  apply: (next: Changes) => Promise<boolean>;
};
const moodOptions = [...new Set(themes.map((t) => t.mood))];
const controls = ["Themes", "Customize", "Ask AI"] as const;
const initial = (draft: Draft): Changes => ({
  name: draft.name,
  headline: draft.headline,
  design:
    draft.design ??
    defaults(
      themes.find(
        (t) =>
          t.id === ({ sea: "harbour", rose: "muse", lime: "meadow", clay: "linen" } as const)[draft.theme],
      )!,
    ),
});

export function Studio({ draft, products, canEdit, apply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<History>({ now: initial(draft), past: [], future: [] });
  const [tab, setTab] = useState<(typeof controls)[number]>("Themes");
  const [filter, setFilter] = useState("All"),
    [query, setQuery] = useState("");
  const [mobile, setMobile] = useState(false),
    [detail, setDetail] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState<Changes | null>(null),
    [brief, setBrief] = useState("");
  const [busy, setBusy] = useState<"ai" | "save" | null>(null),
    [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const { now, past, future } = history;
  const active = pending ?? now;
  const d = active.design,
    t = themes.find((t) => t.id === d.preset)!;
  const items: HostedItem[] = draft.productIds
    .flatMap((id) => {
      const p = products.find((x) => x.id === id);
      return p
        ? [
            {
              index: 0,
              title: p.title,
              description: p.description,
              category: p.category,
              image: p.image,
              priceCents: draft.prices[p.id] ?? 0,
              available: true,
            },
          ]
        : [];
    })
    .slice(0, 20)
    .map((p, i) => ({ ...p, index: i + 1 }));
  const store: HostedStore & { design: Design } = {
    ...active,
    theme: draft.theme,
    name: active.name.trim() || "Your store",
    country: draft.country,
    products: items,
    email: draft.email,
    returns: draft.returns,
    checkoutEnabled: false,
  };
  const view = (index: number) => {
    setDetail(index);
    scroll.current?.scrollTo(0, 0);
  };
  const start = () => {
    setOpen(true);
    setHistory({ now: initial(draft), past: [], future: [] });
    setSaved(false);
    setError("");
    setBrief("");
    setPending(null);
    setQuery("");
    setFilter("All");
    setTab("Themes");
    view(0);
    dialog.current?.showModal();
  };
  const edit = (patch: Partial<Changes>) => {
    setPending(null);
    setError("");
    setHistory({ now: { ...now, ...patch }, past: [...past.slice(-59), now], future: [] });
  };
  const style = (patch: Partial<Design>) => edit({ design: { ...d, ...patch } });
  const select = (preset: Preset) => {
    edit({ design: restyle(preset, d) });
    view(0);
  };
  const save = async () => {
    if (!now.name.trim()) {
      setTab("Customize");
      setError("Enter your store name first.");
      return;
    }
    if (!readDesign(now.design) || /[<>]/.test(now.name + now.headline)) {
      setTab("Customize");
      setError("Use plain text without angle brackets or control characters.");
      return;
    }
    setBusy("save");
    setError("");
    try {
      if (await apply(now)) {
        setSaved(true);
        dialog.current?.close();
      } else setError("The draft is still unsaved. Check the save status in Store Builder.");
    } catch {
      setError("Could not confirm the save. Check your connection.");
    } finally {
      setBusy(null);
    }
  };
  const generate = async () => {
    setBusy("ai");
    setError("");
    setPending(null);
    try {
      const r = await suggestDesign(now.name, draft.country, brief);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      setPending({
        name: r.name,
        headline: r.headline,
        design: {
          ...d,
          preset: r.design.preset,
          paper: r.design.paper,
          accent: r.design.accent,
          font: r.design.font,
          columns: r.design.columns,
          frame: r.design.frame,
          showHero: true,
        },
      });
      view(0);
    } catch {
      setError("Could not reach the AI editor. Try again.");
    } finally {
      setBusy(null);
    }
  };
  const matches = themes.filter(
    (o) =>
      (filter === "All" || o.mood === filter) &&
      [o.name, o.mood, o.layout, o.font, o.art].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  );
  const current = themes.find((x) => x.id === draft.design?.preset);
  return (
    <div className={css.studio}>
      <div className={css.invite}>
        <div>
          <span className={css.tag}>Store studio</span>
          <h2>{current ? current.name + " · Website design" : "Design your website"}</h2>
          <p>
            {saved
              ? "Design saved to your draft. Review it below before publishing."
              : "50 themes, AI suggestions and a live preview of your selected products."}
          </p>
        </div>
        <button type="button" disabled={!canEdit || !items.length} className={css.primary} onClick={start}>
          Open editor ↗
        </button>
      </div>
      <dialog
        ref={dialog}
        className={css.dialog}
        aria-label="Website editor"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => setOpen(false)}
      >
        {open && (
          <div className={css.work}>
            <header className={css.top}>
              <strong>Store studio</strong>
              <button
                type="button"
                disabled={!past.length || !!busy || !!pending}
                onClick={() =>
                  setHistory({
                    now: past[past.length - 1],
                    past: past.slice(0, -1),
                    future: [now, ...future],
                  })
                }
              >
                Undo
              </button>
              <button
                type="button"
                disabled={!future.length || !!busy || !!pending}
                onClick={() => setHistory({ now: future[0], past: [...past, now], future: future.slice(1) })}
              >
                Redo
              </button>
              <div className={css.spacer} />
              <button type="button" disabled={!!busy} onClick={() => dialog.current?.close()}>
                Close
              </button>
              <button
                type="button"
                className={css.primary}
                disabled={!!busy || !!pending || !items.length}
                onClick={save}
              >
                {busy === "save" ? "Saving…" : "Save draft"}
              </button>
            </header>
            <div className={css.workspace}>
              <aside className={css.sidebar}>
                <div className={css.tabs}>
                  {controls.map((label) => (
                    <button
                      type="button"
                      aria-pressed={label === tab}
                      key={label}
                      disabled={!!busy || !!pending}
                      onClick={() => {
                        setTab(label);
                        setError("");
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {error && (
                  <p className={css.error} role="alert">
                    {error}
                  </p>
                )}
                <fieldset disabled={!!busy} className={css.scroll}>
                  {tab === "Themes" ? (
                    <>
                      <div className={css.search}>
                        <input
                          type="search"
                          placeholder="Search themes"
                          aria-label="Search themes"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                        />
                        <select
                          aria-label="Theme style"
                          value={filter}
                          onChange={(e) => setFilter(e.target.value)}
                        >
                          {["All", ...moodOptions].map((k) => (
                            <option key={k}>{k}</option>
                          ))}
                        </select>
                      </div>
                      <p className={css.help}>
                        {matches.length} of 50 themes · {t.name} selected
                      </p>
                      <div className={css.gallery}>
                        {matches.map((o) => (
                          <button
                            type="button"
                            key={o.id}
                            aria-pressed={o.id === t.id}
                            aria-label={o.name + " · " + o.mood}
                            onClick={() => select(o)}
                          >
                            <span
                              className={css.sample}
                              style={styleVars(defaults(o)) as CSSProperties}
                              data-composition={o.layout}
                              aria-hidden="true"
                            >
                              <span>
                                {o.name}
                                <i />
                                <i />
                              </span>
                              {items[0]?.image && (
                                <img
                                  alt=""
                                  loading="lazy"
                                  src={items[0].image}
                                  referrerPolicy="no-referrer"
                                />
                              )}
                            </span>
                            <span className={css.caption}>
                              {o.name}
                              <i style={{ background: o.accent }} />
                            </span>
                            <small>
                              {o.mood} · {o.layout}
                            </small>
                          </button>
                        ))}
                      </div>
                      {!matches.length && (
                        <button
                          type="button"
                          onClick={() => {
                            setFilter("All");
                            setQuery("");
                          }}
                        >
                          Show all themes
                        </button>
                      )}
                    </>
                  ) : tab === "Customize" ? (
                    <>
                      <div className={css.section}>
                        <h3>Brand</h3>
                        <label>
                          Store name
                          <input
                            value={now.name}
                            maxLength={60}
                            onChange={(e) => edit({ name: e.target.value })}
                          />
                        </label>
                        <label>
                          Logo initials
                          <input
                            value={d.mark}
                            maxLength={4}
                            placeholder="Up to 4 letters"
                            onChange={(e) => style({ mark: e.target.value })}
                          />
                        </label>
                        <label>
                          Headline
                          <input
                            maxLength={80}
                            value={now.headline}
                            onChange={(e) => edit({ headline: e.target.value })}
                          />
                        </label>
                      </div>
                      <div className={css.section}>
                        <h3>Appearance</h3>
                        <div className={css.pair}>
                          {(["accent", "paper"] as const).map((k) => (
                            <label key={k}>
                              {k === "paper" ? "Background" : "Accent"}
                              <input
                                type="color"
                                value={d[k]}
                                onChange={(e) => style({ [k]: e.target.value })}
                              />
                              {d[k]}
                            </label>
                          ))}
                        </div>
                        <label>
                          Heading style
                          <select
                            value={d.font}
                            onChange={(e) => style({ font: e.target.value as Design["font"] })}
                          >
                            <option value="serif">Editorial serif</option>
                            <option value="sans">Modern sans</option>
                            <option value="mono">Monospace</option>
                            <option value="display">Bold display</option>
                          </select>
                        </label>
                        <div className={css.pair}>
                          <label>
                            Corners
                            <select
                              value={d.frame}
                              onChange={(e) => style({ frame: e.target.value as Design["frame"] })}
                            >
                              {["square", "rounded", "pill"].map((v) => (
                                <option key={v}>{v}</option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Grid columns
                            <select
                              value={d.columns}
                              disabled={t.layout === "rail"}
                              onChange={(e) =>
                                style({ columns: Number(e.target.value) as Design["columns"] })
                              }
                            >
                              {[2, 3, 4].map((v) => (
                                <option key={v}>{v}</option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <button type="button" onClick={() => select(t)}>
                          Reset theme styling
                        </button>
                      </div>
                      <div className={css.section}>
                        <h3>Homepage</h3>
                        <label>
                          Banner label
                          <input
                            value={d.eyebrow}
                            maxLength={44}
                            onChange={(e) => style({ eyebrow: e.target.value })}
                          />
                        </label>
                        <label>
                          Collection title
                          <input
                            value={d.collection}
                            maxLength={60}
                            onChange={(e) => style({ collection: e.target.value })}
                          />
                        </label>
                        <label>
                          Introduction
                          <textarea
                            rows={3}
                            maxLength={240}
                            value={d.intro}
                            onChange={(e) => style({ intro: e.target.value.replace(/[\n\r\t]/g, " ") })}
                          />
                        </label>
                        {(
                          [
                            ["showHero", "Show hero banner"],
                            ["showCategories", "Show categories"],
                            ["showDetails", "Show descriptions on cards"],
                          ] as const
                        ).map(([k, l]) => (
                          <label className={css.check} key={k}>
                            <input
                              type="checkbox"
                              checked={d[k]}
                              onChange={(e) => style({ [k]: e.target.checked })}
                            />
                            {l}
                          </label>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className={css.section}>
                      <h3>Describe your design</h3>
                      <p className={css.help}>
                        AI suggests a theme, colours, type and headline. It gets your brief, store name and
                        market. Leave private details out.
                      </p>
                      <textarea
                        aria-label="Design brief"
                        rows={5}
                        maxLength={320}
                        disabled={!!pending}
                        value={brief}
                        onChange={(e) => setBrief(e.target.value)}
                        placeholder="A quiet coastal shop with soft blue accents and classic serif headings."
                      />
                      {pending ? (
                        <>
                          <p role="status">Previewing {t.name}. Your products and prices are unchanged.</p>
                          <button
                            type="button"
                            className={css.primary}
                            onClick={() => {
                              edit(pending);
                              setTab("Customize");
                            }}
                          >
                            Use suggestion
                          </button>
                          <button type="button" onClick={() => setPending(null)}>
                            Discard suggestion
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className={css.primary}
                          disabled={brief.trim().length < 3}
                          onClick={generate}
                        >
                          {busy === "ai" ? "Designing…" : "Suggest a design"}
                        </button>
                      )}
                    </div>
                  )}
                </fieldset>
              </aside>
              <section className={css.preview}>
                <div className={css.bar}>
                  <button type="button" onClick={() => view(0)} aria-pressed={!detail}>
                    Home
                  </button>
                  <button type="button" onClick={() => view(1)} aria-pressed={!!detail}>
                    Product
                  </button>
                  <div className={css.spacer} />
                  <button type="button" onClick={() => setMobile(!mobile)} aria-pressed={mobile}>
                    {mobile ? "Full width" : "Mobile"}
                  </button>
                </div>
                <div ref={scroll} className={css.viewport}>
                  <div className={css.browser} data-mobile={mobile}>
                    <StoreCanvas store={store} detail={detail} onView={view} />
                  </div>
                </div>
                <p className={css.status}>
                  {t.name} · Draft preview · {items.length} of {draft.productIds.length} selected · Checkout
                  off
                </p>
              </section>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
