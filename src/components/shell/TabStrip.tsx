"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PINNED, sectionFor } from "./nav";
import { Icon } from "./Icon";

/** Browser-style tab strip on dark navy. The active tab is derived from the
 *  route, never from a fixed list, so tab and page can never disagree. */
export function TabStrip() {
  const pathname = usePathname();
  const current = sectionFor(pathname);

  const tabs = [...PINNED];
  if (!tabs.some((t) => t.label === current.label)) tabs.push(current);

  return (
    <nav className="flex items-end gap-1 bg-navy px-3.5 pt-2.5 overflow-hidden">
      {tabs.map((tab) => {
        const on = tab.label === current.label;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={on ? "page" : undefined}
            className={[
              "flex items-center gap-2 rounded-t-[9px] px-4 whitespace-nowrap text-[14px]",
              on
                ? "-mb-px bg-page pt-[11px] pb-3 font-bold text-primary shadow-[inset_0_3px_0_0_#2563EB]"
                // White at 12.78:1 on the tab fill (#2F2E55) is the ceiling —
                // no colour reads stronger — so legibility past that comes
                // from size and weight, not hex. 14px/700 with more height.
                // The design boards carry the same values.
                : "border border-b-0 border-white/25 bg-white/[.14] py-[11px] font-bold text-white hover:bg-white/[.20]",
            ].join(" ")}
          >
            <Icon name={tab.label} size={15} color={on ? "#2563EB" : "#E6EAF8"} />
            {tab.label}
            <span aria-hidden className="text-[14px] text-[#AEB6D4]">
              ×
            </span>
          </Link>
        );
      })}
      <span className="flex-1" />
      <span className="mb-2 rounded-[7px] border border-white/25 bg-white/[.14] px-3 py-[6px] text-[13px] font-bold text-white">
        4 more
      </span>
    </nav>
  );
}
