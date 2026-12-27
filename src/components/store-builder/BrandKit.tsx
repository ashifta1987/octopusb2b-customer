"use client";
import { useEffect, useState } from "react";
import {
  loadKits,
  saveKit,
  makeKit,
  attachLogo,
} from "@/app/dropship/store-builder/brand-actions";
import { pageAllowance } from "@/app/dropship/store-builder/content-actions";
import {
  applyBrand,
  contrast,
  fonts,
  markSvg,
  palettes,
  readKit,
  starter,
  symbols,
  usable,
  type Entry,
  type Kit,
} from "@/lib/brand-kit";
import type { Design } from "@/lib/store-design";
import type { Draft } from "@/lib/store-builder";
import type { PageUsage } from "@/lib/store-pages";
import type { StudioContent } from "@/lib/studio-content";
import css from "./BrandKit.module.css";

function Mark({ value }: { value: Kit }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <path d={value.symbol} fill={value.accent} />
      <path d={value.detail} fill={value.highlight} />
    </svg>
  );
}
async function png(kit: Kit) {
  const src = URL.createObjectURL(
    new Blob([markSvg(kit)], { type: "image/svg+xml" }),
  );
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error();
    ctx.drawImage(img, 0, 0, 1024, 1024);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((x) => (x ? resolve(x) : reject(Error())), "image/png"),
    );
    return new File([blob], "logo.png", { type: "image/png" });
  } finally {
    URL.revokeObjectURL(src);
  }
}
type Props = {
  draft: Draft;
  now: { name: string; design: Design; studio: StudioContent };
  ready: boolean;
  lock: (on: boolean) => void;
  apply: (v: { design: Design; studio: StudioContent }) => void;
};
const slots = [1, 2, 3, 4, 5, 6];
export function BrandKit({ draft, now, ready, lock, apply }: Props) {
  const [kit, setKit] = useState<Kit>(() => ({
    ...starter(0, 0, now.design.font),
    name: (now.name || "Store").trim().slice(0, 40) + " kit",
  }));
  const [entries, setEntries] = useState<Entry[]>([]);
  const [owner, setOwner] = useState("");
  const [slot, setSlot] = useState(1);
  const [replace, setReplace] = useState(false);
  const [usage, setUsage] = useState<PageUsage | null>();
  const [brief, setBrief] = useState("");
  const [error, setError] = useState("");
  const [appliedDesign, setAppliedDesign] = useState<Design>();
  const [saved, setSaved] = useState(false);
  const [source, setSource] = useState("Starter logo");
  const [busy, setBusy] = useState("");
  const [reload, setReload] = useState(0);
  const prior = entries.find((x) => x.slot === slot);
  const valid = !!readKit(kit) && usable(kit);
  const show = (value: Kit, origin: string) => {
    setKit(value);
    setSource(origin);
    setReplace(false);
    setAppliedDesign(undefined);
    setSaved(false);
    setError("");
  };
  const patch = (v: Partial<Kit>) => show({ ...kit, ...v }, source);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    setOwner("");
    loadKits(draft)
      .then((r) => {
        if (!active) return;
        if (!r.entries) {
          setError(r.error || "Reload kits.");
          return;
        }
        setEntries(r.entries);
        setOwner(r.owner);
        setSlot(slots.find((n) => !r.entries.some((x) => x.slot === n)) || 1);
        setReplace(false);
      })
      .catch(() => {
        if (active) setError("Could not read saved kits.");
      });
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
  }, [ready, draft, reload]);
  async function run(label: string, fn: () => Promise<void>) {
    if (busy || !ready) return;
    lock(true);
    setBusy(label);
    setError("");
    setAppliedDesign(undefined);
    setSaved(false);
    try {
      await fn();
    } catch {
      setError("Could not finish. Check your connection and try again.");
    } finally {
      setBusy("");
      lock(false);
    }
  }
  async function generate() {
    const result = await makeKit(draft, brief);
    if (result.kit) show({ ...result.kit, name: kit.name }, "AI logo");
    else setError(result.error || "Try a different brief.");
    setUsage(await pageAllowance().catch(() => null));
  }
  async function save() {
    if (!valid || !owner || (prior && !replace)) return;
    const result = await saveKit(draft, owner, slot, prior?.version || 0, kit);
    if (!result.saved) {
      setError(result.error || "Reload kits.");
      return;
    }
    setEntries(
      [
        ...entries.filter((x) => x.slot !== slot),
        { recipe: kit, slot, version: (prior?.version || 0) + 1 },
      ].sort((a, b) => a.slot - b.slot),
    );
    setSaved(true);
    setReplace(false);
  }
  async function use() {
    if (!valid) return;
    const result = await attachLogo(draft, await png(kit));
    if ("error" in result) {
      setError(result.error);
      return;
    }
    const design = applyBrand(now.design, kit);
    apply({
      design,
      studio: { ...now.studio, logo: result.asset },
    });
    setAppliedDesign(design);
  }
  async function download(svg: boolean) {
    const file = svg
      ? new Blob([markSvg(kit)], { type: "image/svg+xml" })
      : await png(kit);
    const url = URL.createObjectURL(file),
      a = document.createElement("a");
    a.href = url;
    a.download =
      (kit.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "brand") +
      "-logo." +
      (svg ? "svg" : "png");
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }
  if (!ready)
    return (
      <p role="status">
        Check your selected My Products items, stock and delivery quotes before
        using the brand kit.
      </p>
    );
  return (
    <section className={css.kit} aria-label="Merchant brand kit">
      <header>
        <h3>Brand kit</h3>
        <span>{entries.length} of 6 saved</span>
      </header>
      <div
        className={css.sample}
        style={{
          background: kit.paper,
          color: kit.accent,
          fontFamily: fonts[kit.font],
        }}
      >
        <Mark value={kit} />
        <strong>{now.name || draft.name || "Your store"}</strong>
        <small>
          {source} · {kit.font}
        </small>
      </div>
      <div className={css.buttons}>
        <button
          className={css.primary}
          type="button"
          disabled={!valid}
          onClick={() => run("Applying logo…", use)}
        >
          Apply to editor
        </button>
        <button
          type="button"
          disabled={!valid}
          onClick={() => run("Rendering…", () => download(false))}
        >
          PNG
        </button>
        <button
          type="button"
          disabled={!valid}
          onClick={() => run("Rendering…", () => download(true))}
        >
          SVG
        </button>
      </div>
      <p>
        Apply replaces the logo, heading font and theme colours in the editor.
        You can undo before saving your draft.
      </p>
      {busy && <strong role="status">{busy}</strong>}
      {error && <p role="alert">{error}</p>}
      {appliedDesign === now.design && (
        <p role="status" className={css.notice}>
          Applied in this editor. Undo to revert or save the draft to keep it.
        </p>
      )}
      {!usable(kit) && (
        <p role="alert">
          Increase contrast between the background, symbol and detail or choose
          a palette below.
        </p>
      )}
      <h4>Generate a logo with AI</h4>
      <label>
        Brand direction
        <textarea
          rows={2}
          maxLength={150}
          placeholder="A rounded water drop with a small leaf, forest green and gold"
          value={brief}
          onChange={(e) => setBrief(e.target.value.replace(/\s/g, " "))}
        />
      </label>
      <p>
        AI uses your saved store name, selected product categories and brief.
        Leave out private information.
      </p>
      <button
        className={css.primary}
        type="button"
        disabled={
          brief.trim().length < 3 || usage === undefined || !!usage?.retryAt
        }
        onClick={() => run("Designing your logo…", generate)}
      >
        Generate AI logo
      </button>
      <p>
        {usage?.retryAt
          ? "AI available again " + new Date(usage.retryAt).toLocaleString()
          : usage
            ? usage.remaining + " AI requests left"
            : usage === null
              ? "Allowance unavailable"
              : "Checking AI allowance…"}
      </p>
      <h4>Starter logos</h4>
      <div className={css.marks}>
        {symbols.map((s) => (
          <button
            key={s.name}
            type="button"
            aria-pressed={kit.symbol === s.symbol}
            onClick={() =>
              show(
                { ...kit, symbol: s.symbol, detail: s.detail },
                "Starter logo",
              )
            }
          >
            <span style={{ background: kit.paper }}>
              <Mark value={{ ...kit, symbol: s.symbol, detail: s.detail }} />
            </span>
            {s.name}
          </button>
        ))}
      </div>
      <h4>Colour palette</h4>
      <div className={css.palettes}>
        {palettes.map(({ name, paper, accent, highlight }) => (
          <button
            key={name}
            type="button"
            aria-pressed={
              kit.paper === paper &&
              kit.accent === accent &&
              kit.highlight === highlight
            }
            onClick={() => patch({ paper, accent, highlight })}
          >
            <span>
              {[paper, accent, highlight].map((c) => (
                <i key={c} style={{ background: c }} />
              ))}
            </span>
            {name}
          </button>
        ))}
      </div>
      {(["paper", "accent", "highlight"] as const).map((key, i) => (
        <label className={css.row} key={key}>
          {["Background", "Symbol", "Detail"][i]}
          <code>{kit[key]}</code>
          <input
            type="color"
            value={kit[key]}
            onChange={(e) => patch({ [key]: e.target.value })}
          />
        </label>
      ))}
      <p>Symbol contrast {contrast(kit.paper, kit.accent).toFixed(1)} to 1</p>
      <label>
        Heading typography
        <select
          value={kit.font}
          onChange={(e) => patch({ font: e.target.value as Design["font"] })}
        >
          <option value="serif">Serif · Georgia</option>
          <option value="sans">Sans · Arial</option>
          <option value="display">Display · Impact</option>
          <option value="mono">Mono · Courier New</option>
        </select>
      </label>
      <h4>My saved kits</h4>
      {entries.map((e) => (
        <button
          className={css.saved}
          type="button"
          key={e.slot}
          onClick={() => {
            show(e.recipe, "Saved kit");
            setSlot(e.slot);
          }}
        >
          <span style={{ background: e.recipe.paper }}>
            <Mark value={e.recipe} />
          </span>
          <strong>{e.recipe.name}</strong>
          <span>Load</span>
        </button>
      ))}
      <label>
        Kit name
        <input
          maxLength={48}
          value={kit.name}
          onChange={(e) => patch({ name: e.target.value })}
        />
      </label>
      <label>
        Save location
        <select
          value={slot}
          onChange={(e) => {
            setSlot(Number(e.target.value));
            setReplace(false);
          }}
        >
          {slots.map((n) => (
            <option key={n} value={n}>
              {n} · {entries.find((e) => e.slot === n)?.recipe.name || "Empty"}
            </option>
          ))}
        </select>
      </label>
      {prior && (
        <label className={css.replace}>
          <input
            type="checkbox"
            checked={replace}
            onChange={(e) => setReplace(e.target.checked)}
          />
          Replace “{prior.recipe.name}” in My Account
        </label>
      )}
      <button
        type="button"
        className={css.primary}
        disabled={!owner || !valid || (!!prior && !replace)}
        onClick={() => run("Saving kit…", save)}
      >
        Save brand kit
      </button>
      <button
        type="button"
        onClick={() => {
          setError("");
          setReload((n) => n + 1);
        }}
      >
        Reload kits and allowance
      </button>
      <p>
        Kits are private to your merchant account. They contain no products or
        prices. Loading a kit changes this preview only.
      </p>
      {saved && (
        <p role="status" className={css.notice}>
          Saved to My Account. Your store draft is unchanged.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
