import { picks } from "@/lib/store-marketing";
import { ink, type Preset } from "@/lib/store-design";
import type { HostedItem } from "@/lib/hosted-store";
import css from "./Marketing.module.css";
export function ThemePicks({
  items,
  ids,
  select,
  current,
}: {
  items: (HostedItem & { id: string })[];
  ids: string[];
  select: (p: Preset) => void;
  current: string;
}) {
  const list = picks(ids, items);
  if (!list) return null;
  return (
    <section className={css.picks} aria-label="Theme recommendations">
      <h3>Recommended for your products</h3>
      <p>
        {list.group} · {ids.length} selected · Based on category and collection
        size
      </p>
      <div>
        {list.options.map((t) => (
          <button
            type="button"
            key={t.id}
            aria-pressed={current === t.id}
            onClick={() => select(t)}
          >
            <span
              style={{
                background: t.paper,
                color: ink(t.paper),
                fontFamily:
                  t.font === "serif" ? "Georgia,serif" : "Arial,sans-serif",
              }}
            >
              Aa
              <i style={{ background: t.accent }} />
            </span>
            <strong>{t.name}</strong>
            <small>{t.mood}</small>
          </button>
        ))}
      </div>
    </section>
  );
}
