"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PINNED, sectionFor } from "./nav";
import { Icon } from "./Icon";

/** Browser-style tab strip on dark navy. The active tab is derived from the
 *  route, never from a fixed list, so tab and page can never disagree. */
export function TabStrip() {
  const pathname = usePathname();
  const current = sectionFor(pathname);

  const strip = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = strip.current;
    const selected = nav?.querySelector("a[aria-current]");
    if (!nav || !selected) return;
    const box = selected.getBoundingClientRect();
    const bounds = nav.getBoundingClientRect();
    if (box.right > bounds.right) nav.scrollLeft += box.right - bounds.right + 12;
    else if (box.left < bounds.left) nav.scrollLeft -= bounds.left - box.left + 12;
  }, [pathname]);

  const tabs = [...PINNED];
  if (!tabs.some((t) => t.href === current.href)) tabs.push(current);

  return (
    <nav ref={strip} aria-label="Workspace tabs" className="flex gap-2 bg-navy px-3.5 py-2.5 overflow-x-auto">
      {tabs.map((tab) => {
        const on = tab.href === current.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={on ? "page" : undefined}
            className="portal-tile flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap px-4 text-sm"
          >
            <Icon name={tab.label} size={16} />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
