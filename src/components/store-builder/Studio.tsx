"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { WebsitePages } from "./WebsitePages";
import { readPages,type Slug } from "@/lib/store-pages";
import { StoreSeo } from "./StoreSeo";
import { BrandKit } from "./BrandKit";
import { ThemePicks } from "./ThemePicks";
import { Promotion } from "./Promotion";
import { StudioTools } from "./StudioTools";
import {projectPromo,freshContent,readStudio,type StudioContent} from "@/lib/studio-content";
import { ShopperPreview } from "./ShopperPreview";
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
import { DesignAssistant } from "./DesignAssistant";
import { designScore } from "@/lib/design-score";
import type { Look } from "@/lib/design-proposal";
import css from "./Studio.module.css";

type Changes = { name: string; headline: string; design: Design;studio:StudioContent;restored?:number;classic?:Draft["theme"] };
type History = { now: Changes; past: Changes[]; future: Changes[] };
type Props = {
  project?:boolean;
  draft: Draft;
  products: StoreProduct[];
  previewReady:boolean;
  canEdit: boolean;
  apply: (next: Partial<Draft>) => Promise<boolean>;
};
const moodOptions = [...new Set(themes.map((t) => t.mood))];
const controls = ["Themes", "Brand kit", "Customize", "Ask AI","Promote","Content","Products","Pages","SEO","History"] as const;
const initial = (draft: Draft): Changes => ({
  name: draft.name,
  headline: draft.headline,
  studio: draft.studio??freshContent(),
  design:
    draft.design ??
    defaults(
      themes.find(
        (t) =>
          t.id === ({ sea: "harbour", rose: "muse", lime: "meadow", clay: "linen" } as const)[draft.theme],
      )!,
    ),
});

export function Studio({ project, draft, products, canEdit, apply, previewReady }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const confirmClose = useRef<HTMLDialogElement>(null);
  const storeName = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const scoreOpener = useRef<HTMLButtonElement>(null);
  const fromScore = useRef(false);
  const [baseline, setBaseline] = useState("");
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<History>({ now: initial(draft), past: [], future: [] });
  const [tab, setTab] = useState<(typeof controls)[number]>("Themes");
  const [filter, setFilter] = useState("All"),
    [query, setQuery] = useState("");
  const [mobile, setMobile] = useState(false),
    [detail, setDetail] = useState(0);
  const previewScroll = useRef<HTMLDivElement>(null);
  const [previewPage,setPreviewPage] = useState<{detail:number;page?:Slug}>({detail:0});
  const scroll = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState<{look:Look;before:boolean;studio?:StudioContent;mark?:React.ReactNode} | null>(null);
  const [busy, setBusy] = useState<"ai" | "save" | "tools" | null>(null),
    [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const { now, past, future } = history;
  const unsaved = open && (!!pending || JSON.stringify(now) !== baseline);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
  useEffect(() => {
    if (open && tab === "Customize" && error === "Enter your store name first.") {
      storeName.current?.focus();
    }
  }, [open, tab, error]);
  const close = () => {
    if (busy) return;
    if (unsaved) confirmClose.current?.showModal();
    else dialog.current?.close();
  };
  const chooseTool = (label: (typeof controls)[number]) => {
    setTab(label);
    setError("");
  };
  const active = !open ? initial(draft) : pending ? { ...now, studio:pending.studio??now.studio, design: pending.look.design, headline: pending.look.headline } : now;
  const d = active.design,
    t = themes.find((t) => t.id === d.preset)!;
  const items: (HostedItem & {id:string})[] = draft.productIds
    .flatMap((id) => {
      const p = products.find((x) => x.id === id);
      return p
        ? [
            {
              index: 0,id:p.id,collections:active.studio.groups.filter(g=>g.ids.includes(p.id)).map(g=>g.title),
              title: p.title,
              description: active.studio.copy[p.id]||p.description,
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
  const store: HostedStore & { design: Design; studio:StudioContent } = {
    ...active,
    studio:{...active.studio,promo:projectPromo(active.studio.promo,items)},
    theme: draft.theme,
    name: active.name.trim() || "Your store",
    country: draft.country,
    products: items,
    email: draft.email,
    returns: draft.returns,
    checkoutEnabled: false,
  };
  const [page,setPage]=useState<Slug>();
  const showPage=(slug?:Slug)=>{setPage(slug);setDetail(0);scroll.current?.scrollTo(0,0)};
  const view = (index: number) => {
    setPage(undefined);
    setDetail(index);
    scroll.current?.scrollTo(0, 0);
  };
  const start = (tool: "Themes" | "Ask AI" = "Themes") => {
    fromScore.current = tool === "Ask AI";
    setPreviewPage({detail:0});
    setOpen(true);
    const starting = initial(draft);
    setBaseline(JSON.stringify(starting));
    setHistory({ now: starting, past: [], future: [] });
    setSaved(false);
    setError("");
    setPending(null);
    setQuery("");
    setFilter("All");
    setTab(tool);
    view(0);
    setMobile(false);
  };
  // Wait until the controls are mounted so native focus lands inside the editor.
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);
  const edit = (patch: Partial<Changes>) => {
    setPending(null);
    setError("");
    setHistory({ now: { ...now,restored:undefined,classic:undefined, ...patch }, past: [...past.slice(-59), now], future: [] });
  };
  const style = (patch: Partial<Design>) => edit({ design: { ...d, ...patch } });
  const select = (preset: Preset) => {
    edit({ design: restyle(preset, d) });
    view(0);
  };
  const save = async () => {
    if (!canEdit || busy || pending) return;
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
    if(now.studio.pages&&!readPages(now.studio.pages)){
      setTab("Pages");setError("Give each page a menu label and add plain text to every enabled page. Remove angle brackets and control characters.");return;
    }
    const studio=readStudio(now.studio,items.map(p=>p.id));
    if(!studio||new Set(studio.groups.map(g=>g.title.trim().toLowerCase())).size!==studio.groups.length){
      setError("Use plain text and give each collection a different name.");return;
    }
    setBusy("save");
    setError("");
    try {
      if (await apply({name:now.name,headline:now.headline,...(now.classic?{theme:now.classic,design:undefined,studio:undefined}:{design:now.design,studio})})) {
        setSaved(true);
        dialog.current?.close();
      } else setError("The draft is still unsaved. Check the save status in Store Builder.");
    } catch {
      setError("Could not confirm the save. Check your connection.");
    } finally {
      setBusy(null);
    }
  };
  const matches = themes.filter(
    (o) =>
      (filter === "All" || o.mood === filter) &&
      [o.name, o.mood, o.layout, o.font, o.art].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  );
  const savedLook = initial(draft);
  const savedItems = items.map(p => ({
    category: p.category,
    description: savedLook.studio.copy[p.id] || products.find(x => x.id === p.id)?.description || "",
  }));
  const report = previewReady ? designScore(savedLook, savedItems) : null;
  const current = themes.find((x) => x.id === draft.design?.preset);
  return (
    <div className={css.studio}>
      <div className={css.invite}>
        <div>
          <span className={css.tag}>Store studio</span>
          <h2>{current ? current.name + " · Website design" : "Design your website"}</h2>
          <p>
            {saved
              ? "Design saved to your draft. Open Review before publishing."
              : "Choose a theme, edit your brand kit, arrange sections, create pages and improve search listings."}
          </p>
        </div>
        <div className={css.entry}>
        {report && <button ref={scoreOpener} type="button" disabled={!canEdit} onClick={() => start("Ask AI")}>
          Design score · {report.score}/100
        </button>}
        <button type="button" ref={opener} disabled={!canEdit || !items.length} className={css.primary} onClick={() => start()}>
          Open editor ↗
        </button>
        </div>
      </div>
      {!project && !open && previewReady && <section aria-label="Private draft preview" className="mt-4 overflow-hidden rounded-xl border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm font-semibold">
          <span>Draft preview · Checkout off</span>
          <button type="button" className="min-h-11 text-blue-800" aria-pressed={mobile}
            onClick={()=>setMobile(!mobile)}>{mobile ? "Full width" : "Mobile preview"}</button>
        </div>
        <div ref={previewScroll} className="overflow-auto border-t border-line bg-slate-100" style={{maxHeight:"62vh"}}>
          <div className="mx-auto bg-white" style={{maxWidth:mobile ? 390 : "100%"}}>
            <StoreCanvas key={draft.productIds.join(",")} store={store} privateContacts={!project} detail={previewPage.detail} page={previewPage.page}
              onView={detail=>{setPreviewPage({detail});previewScroll.current?.scrollTo(0,0)}}
              onPage={page=>{setPreviewPage({page,detail:0});previewScroll.current?.scrollTo(0,0)}} />
          </div>
        </div>
      </section>}
      <dialog
        ref={dialog}
        className={css.dialog}
        aria-label="Website editor"
        onCancel={(e) => {
          if (e.target !== e.currentTarget) return;
          e.preventDefault();
          close();
        }}
        onClose={(event) => {
          if (event.target !== event.currentTarget) return;
          setOpen(false);
          (fromScore.current && scoreOpener.current || opener.current)?.focus();
        }}
      >
        {open && (
          <div className={css.work}>
            <dialog ref={confirmClose} className={css.confirmClose} aria-label="Discard unsaved edits?">
              <h2>Discard unsaved edits?</h2>
              <p>Keep editing to review your changes and save your draft.</p>
              <div>
                <button type="button" className={css.primary} onClick={() => confirmClose.current?.close()}>
                  Keep editing
                </button>
                <button type="button" onClick={() => {
                  confirmClose.current?.close();
                  dialog.current?.close();
                }}>
                  Discard edits
                </button>
              </div>
            </dialog>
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
              <button type="button" disabled={!!busy} onClick={close}>
                Close
              </button>
              <button
                type="button"
                className={css.primary}
                disabled={!canEdit || !!busy || !!pending || !items.length}
                onClick={save}
              >
                {busy === "save" ? "Saving…" : "Save draft"}
              </button>
            </header>
            <div className={css.workspace}>
              <aside className={css.sidebar}>
                <label className={css.toolPicker}>
                  Editor tool
                  <select
                    value={tab}
                    disabled={!!busy || !!pending}
                    onChange={(e) => chooseTool(controls[e.currentTarget.selectedIndex])}
                  >
                    {controls.filter(label=>!project||label!=="History").map((label) => <option key={label}>{label}</option>)}
                  </select>
                </label>
                <div className={css.tabs} role="group" aria-label="Editor tools">
                  {controls.filter(label=>!project||label!=="History").map((label) => (
                    <button
                      type="button"
                      aria-pressed={label === tab}
                      key={label}
                      disabled={!!busy || !!pending}
                      onClick={() => chooseTool(label)}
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
                <fieldset hidden={tab!=="Pages"} disabled={!!busy||tab!=="Pages"} className={css.scroll}>
                  <WebsitePages visible={tab==="Pages"} pages={now.studio.pages} show={showPage} lock={on=>setBusy(on?"tools":null)} change={pages=>edit({studio:{...now.studio,pages}})}/>
                </fieldset>
                <fieldset key={tab} hidden={tab==="Pages"} disabled={!canEdit || !!busy} className={css.scroll}>
                  {tab==="Pages"?null:tab==="SEO"?
                    <StoreSeo draft={draft} content={now.studio} name={now.name} headline={now.headline} items={items} ready={previewReady} change={patch=>edit({studio:{...now.studio,...patch}})} view={view} lock={on=>setBusy(on?"tools":null)}/>
                  :tab==="Brand kit"?
                    <BrandKit draft={draft} now={now} ready={previewReady} lock={on=>setBusy(on?"tools":null)} apply={v=>{edit(v);view(0)}}/>
                  :tab==="Promote"?
                    <Promotion now={now} draft={draft} items={items} ready={previewReady}
                      lock={on=>setBusy(on?"tools":null)}
                      preview={(change,before,mark)=>{
                        view(0);
                        setPending(change?{look:{design:change.design,headline:now.headline},studio:change.studio,before,mark}:null);
                      }}
                      apply={change=>{edit(change);view(0);setTab("Content");}}
                    />:tab==="Content"||tab==="Products"||tab==="History" ?
                    <StudioTools tab={tab} value={now.studio} hero={d.showHero} name={now.name} headline={now.headline} restored={now.restored}
                      items={items.map(({id,title})=>({id,title,description:products.find(p=>p.id===id)?.description??""}))}
                      view={view} lock={on=>setBusy(on?"tools":null)}
                      change={patch=>edit({studio:{...now.studio,...patch}})}
                      restore={v=>{
                        const restored=initial({...draft,name:v.name,headline:v.headline,theme:v.theme,design:v.design,studio:readStudio(v.studio,items.map(p=>p.id))});
                        edit({...restored,restored:v.revision,classic:v.design?undefined:v.theme});view(0)
                      }}/>
                    :tab === "Themes" ? (
                    <>
                      {previewReady && !query && filter==="All" && <ThemePicks items={items} ids={draft.productIds} current={t.id} select={select}/>}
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
                            ref={storeName}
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
                    <DesignAssistant now={now} items={previewReady ? items : []} country={draft.country} busy={busy==="ai"}
                      lock={on=>setBusy(on?"ai":null)}
                      preview={(look,before)=>{
                        if(!pending&&look)view(0);
                        setPending(look?{look,before}:null);
                      }}
                      apply={look=>{edit({design:look.design,headline:look.headline});setTab("Customize");}}
                    />
                  )}
                </fieldset>
              </aside>
              <section className={css.preview}>
                <div className={css.bar}>
                  <button type="button" onClick={() => view(0)} aria-pressed={!detail&&!page}>
                    Home
                  </button>
                  <button type="button" onClick={() => view(1)} aria-pressed={!!detail}>
                    Product
                  </button>
                  <div className={css.spacer} />
                  {!project && <ShopperPreview previewMark={pending?.mark} draft={draft} store={store} ready={previewReady} disabled={!!busy} classic={!!now.classic&&(!pending||pending.before)}/>}
                  <button type="button" onClick={() => setMobile(!mobile)} aria-pressed={mobile}>
                    {mobile ? "Full width" : "Mobile"}
                  </button>
                </div>
                <div ref={scroll} className={css.viewport}>
                  <div className={css.browser} data-mobile={mobile}>
                    <StoreCanvas previewMark={pending?.mark} key={tab==="Promote"?(pending?"promotion":"original"):"studio"} store={store} detail={detail} onView={view} page={page} onPage={showPage} />
                  </div>
                </div>
                <p className={css.status}>
                  {now.classic&&(!pending||pending.before)?"Classic approximation":t.name} · {pending?(pending.before?"Before":"After"):"Draft preview"} · {items.length} of {draft.productIds.length} selected · Checkout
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

