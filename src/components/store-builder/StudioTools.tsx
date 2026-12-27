"use client";
import { useEffect, useState, useRef } from "react";
import {
  uploadBrand,
  suggestCopy,
  versions,
} from "@/app/dropship/store-builder/content-actions";
import {
  assetUrl,
  move,
  type Block,
  type StudioContent,
} from "@/lib/studio-content";
import { themes } from "@/lib/store-design";
import css from "./Studio.module.css";

type Saved = NonNullable<Awaited<ReturnType<typeof versions>>>[number];
type Item = { id: string; title: string; description: string };
type Props = {
  tab: "Content" | "Products" | "History";
  value: StudioContent;
  change: (patch: Partial<StudioContent>) => void;
  items: Item[];
  view: (i: number) => void;
  lock: (state: boolean) => void;
  restore: (snapshot: Saved) => void;
  name: string;
  headline: string;
  restored?: number;
  hero: boolean;
};
const labels: Record<Block, string> = {
  hero: "Hero",
  banner: "Banner & promotion",
  story: "Our story",
  collections: "Collections",
  products: "Product grid",
};
const line = (text: string) => text.replace(/[\t\r\n]/g, " ");
function Artwork({
  kind,
  value,
  change,
  view,
  lock,
}: Pick<Props, "value" | "change" | "lock" | "view"> & {
  kind: "logo" | "banner";
}) {
  const [message, setMessage] = useState("");
  const id = value[kind];
  const upload = async (file: File) => {
    if (
      file.size > 2097152 ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type)
    ) {
      setMessage("Select a PNG, JPEG or WebP up to 2 MB.");
      return;
    }
    const data = new FormData();
    data.set("file", file);
    data.set("kind", kind);
    lock(true);
    setMessage("Processing image…");
    try {
      const r = await uploadBrand(data);
      if ("error" in r) {
        setMessage(r.error);
        return;
      }
      change({ [kind]: r.asset });
      setMessage("Uploaded privately. Save your draft to keep this image.");
      view(0);
    } catch {
      setMessage("Upload failed. Try again.");
    } finally {
      lock(false);
    }
  };
  return (
    <div className={css.artwork}>
      <label>
        {kind === "logo" ? "Store logo" : "Homepage banner"}
        {id && <img src={assetUrl(id)} alt={"Current " + kind} />}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void upload(f);
          }}
        />
      </label>
      {id && (
        <button
          type="button"
          onClick={() => {
            change({ [kind]: "" });
            setMessage("");
          }}
        >
          Remove {kind}
        </button>
      )}
      {message && (
        <p className={css.help} role="status">
          {message}
        </p>
      )}
    </div>
  );
}
function Pages(props: Props) {
  const { value: v, change, name, headline, hero } = props;
  const pointer = useRef<number | null>(null);
  function target(row: HTMLLIElement, x: number, y: number) {
    const list = row.parentElement;
    const hit = document.elementFromPoint(x, y)?.closest("li");
    if (!list || !hit || hit.parentElement !== list) return null;
    return v.order[Array.from(list.children).indexOf(hit)] ?? null;
  }
  const [over, setOver] = useState<Block | null>(null);
  const enabled: Record<Block, boolean> = {
    hero,
    banner: !!v.banner||!!v.promo,
    story: !!v.story.trim(),
    collections: v.groups.some((g) => g.ids.length > 0),
    products: true,
  };
  const reposition = (from: Block, to: Block) => {
    change({ order: move(v.order, from, to) });
    setOver(null);
    props.view(0);
  };
  return (
    <>
      <div className={css.section}>
        <h3>Homepage sections</h3>
        <p className={css.help}>
          Drag to reorder or use the arrows. Empty sections stay hidden.
        </p>
        <ol className={css.sort}>
          {v.order.map((b, i) => (
            <li
              key={b}
              data-over={over === b}
              onPointerDown={(event) => {
                const origin = event.target as HTMLElement;
                if (
                  !event.isPrimary ||
                  event.button !== 0 ||
                  origin.closest("button")
                )
                  return;
                // Keep vertical scrolling available outside the grip on touch screens.
                if (
                  event.pointerType === "touch" &&
                  !origin.closest("[data-grip]")
                )
                  return;
                event.preventDefault();
                pointer.current = event.pointerId;
                event.currentTarget.setPointerCapture(event.pointerId);
                setOver(b);
              }}
              onPointerMove={(event) => {
                const row = event.currentTarget;
                if (
                  pointer.current !== event.pointerId ||
                  !row.hasPointerCapture(event.pointerId)
                )
                  return;
                setOver(target(row, event.clientX, event.clientY));
              }}
              onPointerUp={(event) => {
                const row = event.currentTarget;
                if (
                  pointer.current !== event.pointerId ||
                  !row.hasPointerCapture(event.pointerId)
                )
                  return;
                row.releasePointerCapture(event.pointerId);
                const to = target(row, event.clientX, event.clientY);
                setOver(null);
                if (to && to !== b) reposition(b, to);
              }}
              onLostPointerCapture={(event) => {
                if (pointer.current === event.pointerId) {
                  pointer.current = null;
                  setOver(null);
                }
              }}
            >
              <span data-grip aria-hidden="true">
                ⠿
              </span>
              <strong>
                {labels[b]}
                {!enabled[b] && <small> · Hidden</small>}
              </strong>
              {([-1, 1] as const).map((n) => (
                <button
                  type="button"
                  key={n}
                  disabled={!v.order[i + n]}
                  aria-label={"Move " + labels[b] + (n === 1 ? " down" : " up")}
                  onClick={() => reposition(b, v.order[i + n])}
                >
                  {n === 1 ? "↓" : "↑"}
                </button>
              ))}
            </li>
          ))}
        </ol>
        <label>
          Our story
          <textarea
            rows={4}
            value={v.story}
            maxLength={500}
            onChange={(e) => change({ story: line(e.target.value) })}
          />
        </label>
      </div>
      <div className={css.section}>
        <h3>Brand images</h3>
        <p className={css.help}>
          PNG, JPEG or WebP up to 2 MB each. Use a wide banner and artwork you
          own.
        </p>
        <Artwork kind="logo" {...props} />
        <Artwork kind="banner" {...props} />
      </div>
      <div className={css.section}>
        <h3>Search & sharing</h3>
        <label>
          SEO title
          <input
            maxLength={65}
            value={v.seoTitle}
            placeholder={name}
            onChange={(e) => change({ seoTitle: e.target.value })}
          />
        </label>
        <label>
          Meta description · {v.summary.length}/160
          <textarea
            value={v.summary}
            maxLength={160}
            placeholder={headline}
            rows={3}
            onChange={(e) => change({ summary: line(e.target.value) })}
          />
        </label>
        <div className={css.snippet}>
          <strong>{v.seoTitle.trim() || name || "Your store"}</strong>
          <p>{v.summary.trim() || headline}</p>
        </div>
        <label className={css.check}>
          <input
            type="checkbox"
            checked={v.searchable}
            onChange={(e) => change({ searchable: e.target.checked })}
          />
          Allow search engines to index my published store and product pages
        </label>
        <p className={css.help}>
          Each product uses its title, approved photo and storefront
          description. Visibility changes only after publishing.
        </p>
      </div>
    </>
  );
}
function Products({ value: v, change, items, lock, view }: Props) {
  const [id, setId] = useState(items[0]?.id),
    [tone, setTone] = useState("Simple");
  const [candidate, setCandidate] = useState(""),
    [message, setMessage] = useState("");
  const current = items.find((p) => p.id === id) ?? items[0];
  if (!current) return <p>Select a product first.</p>;
  const update = (text: string) => {
    const copy = { ...v.copy };
    if (text) copy[current.id] = text;
    else delete copy[current.id];
    change({ copy });
    view(items.indexOf(current) + 1);
  };
  const generate = async () => {
    setCandidate("");
    setMessage("Writing a suggestion…");
    lock(true);
    try {
      const r = await suggestCopy(current.id, tone);
      if ("error" in r) setMessage(r.error);
      else {
        setCandidate(r.description);
        setMessage("Check the facts before using this text.");
      }
    } catch {
      setMessage("AI is unavailable. You can still edit manually.");
    } finally {
      lock(false);
    }
  };
  const group = (i: number, patch: Partial<StudioContent["groups"][number]>) =>
    change({
      groups: v.groups.map((g, n) => (n === i ? { ...g, ...patch } : g)),
    });
  return (
    <>
      <div className={css.section}>
        <h3>Product descriptions</h3>
        <label>
          Selected product
          <select
            value={current.id}
            onChange={(e) => {
              setId(e.target.value);
              setMessage("");
              setCandidate("");
              view(items.findIndex((p) => p.id === e.target.value) + 1);
            }}
          >
            {items.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
        <details>
          <summary>Original description</summary>
          <p className={css.help}>{current.description || "No description"}</p>
        </details>
        <label>
          Storefront description
          <textarea
            rows={5}
            maxLength={800}
            value={v.copy[current.id] ?? ""}
            placeholder={current.description || "Use the original description"}
            onChange={(e) => update(line(e.target.value))}
          />
        </label>
        {v.copy[current.id] && (
          <button type="button" onClick={() => update("")}>
            Restore original description
          </button>
        )}
        <label>
          AI tone
          <select
            value={tone}
            onChange={(e) => {
              setTone(e.target.value);
              setCandidate("");
              setMessage("");
            }}
          >
            {["Simple", "Editorial", "Practical", "Playful"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <p className={css.help}>
          AI uses this item’s title, category and original description. Changes
          apply only to your website.
        </p>
        <button type="button" className={css.primary} onClick={generate}>
          Suggest description
        </button>
        {message && <p role="status">{message}</p>}
        {candidate && (
          <div className={css.snippet}>
            <p>{candidate}</p>
            <button
              type="button"
              onClick={() => {
                update(candidate);
                setCandidate("");
                setMessage("");
              }}
            >
              Use description
            </button>{" "}
            <button
              type="button"
              onClick={() => {
                setCandidate("");
                setMessage("");
              }}
            >
              Discard
            </button>
          </div>
        )}
      </div>
      <div className={css.section}>
        <h3>Collections · {v.groups.length}/8</h3>
        <p className={css.help}>
          Choose from your store selection. A product may appear in more than
          one collection.
        </p>
        {v.groups.map((g, i) => (
          <div className={css.groupEdit} key={i}>
            <label>
              Collection {i + 1}
              <input
                maxLength={48}
                value={g.title}
                onChange={(e) => group(i, { title: e.target.value })}
              />
            </label>
            {items.map((p) => (
              <label key={p.id} className={css.check}>
                <input
                  type="checkbox"
                  checked={g.ids.includes(p.id)}
                  onChange={(e) => {
                    group(i, {
                      ids: e.target.checked
                        ? [...g.ids, p.id]
                        : g.ids.filter((id) => id !== p.id),
                    });
                    view(0);
                  }}
                />
                {p.title}
              </label>
            ))}
            <button
              type="button"
              onClick={() =>
                change({ groups: v.groups.filter((_, n) => n !== i) })
              }
            >
              Remove collection
            </button>
          </div>
        ))}
        <button
          type="button"
          disabled={v.groups.length >= 8}
          onClick={() => {
            change({
              groups: [
                ...v.groups,
                { title: "Collection " + (v.groups.length + 1), ids: [] },
              ],
            });
            view(0);
          }}
        >
          + Add collection
        </button>
      </div>
    </>
  );
}
function Versions({ restore, restored }: Props) {
  const [records, setRecords] = useState<Saved[] | null>(),
    [run, setRun] = useState(0);
  useEffect(() => {
    let active = true;
    setRecords(undefined);
    versions()
      .then((v) => {
        if (active) setRecords(v);
      })
      .catch(() => {
        if (active) setRecords(null);
      });
    return () => {
      active = false;
    };
  }, [run]);
  return (
    <div className={css.section}>
      <h3>Design history</h3>
      <p className={css.help}>
        Preview recent and named designs here. Restoring affects this preview first.
        Products, prices, contact details and policies stay current. Save your
        draft and approve publication separately.
      </p>
      <a className="inline-block py-3 font-semibold text-blue-800 underline" href="/dropship/store-builder/history" target="_blank" rel="noopener noreferrer">Compare saved designs in a new tab ↗</a>
      <p className={css.help}>Save editor changes first to include them. Reload the builder after a rollback.</p>
      {records === undefined ? (
        <p>Loading versions…</p>
      ) : records === null ? (
        <button type="button" onClick={() => setRun(run + 1)}>
          Retry loading versions
        </button>
      ) : records.length === 0 ? (
        <p>
          Earlier designs will appear here after your next design change is
          saved.
        </p>
      ) : (
        records.map((r) => (
          <div className={css.groupEdit} key={r.revision}>
            <strong>
              {r.name || "Untitled"} ·{" "}
              {themes.find((t) => t.id === r.design?.preset)?.name ?? "Classic"}
            </strong>
            <small>
              Revision {r.revision} · {new Date(r.at).toLocaleString()}
            </small>
            <p>{r.headline}</p>
            <button type="button" onClick={() => restore(r)}>
              {restored === r.revision
                ? "Restored in preview"
                : "Restore to preview"}
            </button>
            {!r.design && (
              <small>
                The preview uses the closest Studio theme. Saving restores the
                original classic layout.
              </small>
            )}
          </div>
        ))
      )}
    </div>
  );
}
export function StudioTools(props: Props) {
  return props.tab === "Content" ? (
    <Pages {...props} />
  ) : props.tab === "Products" ? (
    <Products {...props} />
  ) : (
    <Versions {...props} />
  );
}
