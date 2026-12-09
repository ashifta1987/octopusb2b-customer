import { Shell } from "@/components/shell/Shell";
import { PageHead } from "@/components/detail";

/**
 * /style/buttons — the live Buttons reference sheet (BRIEF §5).
 * 9 intents × 4 appearances, heights 30 / 36 / 40, 6px radius, 16px icons.
 * Colours are taken from design/Buttons.dc.html. Icons are inline SVG (no
 * icon package is installed); each button carries an icon and a verb.
 */

type Intent = { key: string; label: string; verb: string; solid: string; hover: string; softBg: string; softFg: string; icon: string };

const I: Intent[] = [
  { key: "create", label: "Create and primary", verb: "Add product", solid: "#2563EB", hover: "#1D4ED8", softBg: "#DBEAFE", softFg: "#1D4ED8", icon: "M12 5v14M5 12h14" },
  { key: "edit", label: "Edit and modify", verb: "Edit", solid: "#C2410C", hover: "#9A3412", softBg: "#FFEDD5", softFg: "#9A3412", icon: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4" },
  { key: "success", label: "Save and confirm", verb: "Save changes", solid: "#15803D", hover: "#166534", softBg: "#DCFCE7", softFg: "#166534", icon: "M5 12l5 5L20 7" },
  { key: "verify", label: "Verify and validate", verb: "Verify supplier", solid: "#0E7490", hover: "#155E75", softBg: "#CFFAFE", softFg: "#155E75", icon: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4" },
  { key: "publish", label: "Publish and release", verb: "Publish", solid: "#7C3AED", hover: "#6D28D9", softBg: "#EDE9FE", softFg: "#6D28D9", icon: "M12 19V5M5 12l7-7 7 7" },
  { key: "warning", label: "Warning and temporary", verb: "Hold", solid: "#FACC15", hover: "#EAB308", softBg: "#FEF9C3", softFg: "#854D0E", icon: "M9 5v14M15 5v14" },
  { key: "destructive", label: "Destructive", verb: "Delete", solid: "#DC2626", hover: "#B91C1C", softBg: "#FEE2E2", softFg: "#B91C1C", icon: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" },
  { key: "utility", label: "Utility and processing", verb: "Export", solid: "#18181B", hover: "#27272A", softBg: "#F4F4F5", softFg: "#18181B", icon: "M12 4v12M7 11l5 5 5-5M5 20h14" },
  { key: "secondary", label: "Secondary", verb: "Cancel", solid: "#FFFFFF", hover: "#F1F5F9", softBg: "#FFFFFF", softFg: "#334155", icon: "M6 6l12 12M18 6L6 18" },
];

function Icon({ d }: { d: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

const base = "inline-flex items-center gap-1.5 rounded-button border px-3 text-[13px] font-semibold transition-colors";

function Btn({ i, look, h = 36, iconOnly }: { i: Intent; look: "solid" | "soft" | "outline" | "ghost"; h?: 30 | 36 | 40; iconOnly?: boolean }) {
  const dark = i.key === "warning" ? "#422006" : i.key === "secondary" ? "#334155" : "#FFFFFF";
  const styles: Record<typeof look, React.CSSProperties> = {
    solid: { background: i.solid, borderColor: i.key === "secondary" ? "#CBD2DC" : i.solid, color: dark },
    soft: { background: i.softBg, borderColor: i.softBg === "#FFFFFF" ? "#E4E7EC" : i.softBg, color: i.softFg },
    outline: { background: "#FFFFFF", borderColor: i.key === "secondary" ? "#CBD2DC" : i.solid, color: i.key === "warning" ? "#854D0E" : i.softFg },
    ghost: { background: "transparent", borderColor: "transparent", color: i.softFg },
  };
  return (
    <button type="button" aria-label={iconOnly ? i.verb : undefined} className={`${base} ${iconOnly ? "px-2" : ""}`} style={{ ...styles[look], height: h }}>
      <Icon d={i.icon} />
      {!iconOnly && i.verb}
    </button>
  );
}

export default function ButtonsPage() {
  return (
    <Shell>
      <PageHead title="Button system" />
      <p className="mt-1 text-[13px] text-[#6B7280]">
        Nine intents, four appearances. Colour is never the only signal: every button carries an icon and a verb.
      </p>
      <div className="mt-4 overflow-x-auto rounded-card border border-line bg-white">
        <table className="w-full text-[13px]">
          <caption className="sr-only">Button intents and appearances</caption>
          <thead>
            <tr className="bg-[#FAFBFC] text-left text-[11px] uppercase tracking-wide text-[#6B7280]">
              {["Intent", "Solid", "Soft", "Outline", "Ghost"].map((h) => (
                <th key={h} scope="col" className="border-b border-line px-3 py-2.5 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {I.map((i) => (
              <tr key={i.key} className="border-b border-[#EEF0F4] last:border-0">
                <td className="px-3 py-3">
                  <div className="font-semibold text-heading">{i.label}</div>
                  <code className="text-[11px] text-[#6B7280]">intent=&quot;{i.key}&quot;</code>
                  <div className="text-[11px] text-[#6B7280]">
                    {i.solid} → {i.hover} · soft {i.softBg} / {i.softFg}
                  </div>
                </td>
                <td className="px-3 py-3"><Btn i={i} look="solid" /></td>
                <td className="px-3 py-3"><Btn i={i} look="soft" /></td>
                <td className="px-3 py-3"><Btn i={i} look="outline" /></td>
                <td className="px-3 py-3"><Btn i={i} look="ghost" iconOnly /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[12px] text-[#6B7280]">
        Solid: one per action group. Soft: table row actions. Outline: secondary. Ghost: toolbars and icon-only, with an
        accessible name.
      </p>
      <section className="mt-6 rounded-card border border-line bg-white p-4">
        <h2 className="mb-3 text-[14px] font-[650] text-heading">Sizes</h2>
        <div className="flex items-end gap-3">
          <Btn i={I[0]} look="solid" h={30} />
          <Btn i={I[0]} look="solid" h={36} />
          <Btn i={I[0]} look="solid" h={40} />
        </div>
        <p className="mt-3 text-[12px] text-[#6B7280]">Heights 30 / 36 / 40 · radius 6px · border 1px · icon 16px</p>
      </section>
    </Shell>
  );
}
