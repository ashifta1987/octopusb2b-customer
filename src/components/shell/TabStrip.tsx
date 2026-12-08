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
              "flex items-center gap-[7px] rounded-t-[9px] px-3.5 whitespace-nowrap text-[12.5px]",
              on
                ? "-mb-px bg-page pt-[9px] pb-2.5 font-bold text-primary shadow-[inset_0_3px_0_0_#2563EB]"
                : "border border-b-0 border-white/15 bg-white/[.09] py-[9px] font-medium text-[#C9CEE4] hover:bg-white/[.14]",
            ].join(" ")}
          >
            <Icon name={tab.label} size={14} color={on ? "#2563EB" : "#A7AECB"} />
            {tab.label}
            <span aria-hidden className="text-[13px] text-[#7C85A8]">
              ×
            </span>
          </Link>
        );
      })}
      <span className="flex-1" />
      <span className="mb-2 rounded-[7px] border border-white/15 bg-white/10 px-2.5 py-[5px] text-[12px] font-semibold text-[#C9CEE4]">
        4 more
      </span>
    </nav>
  );
}
