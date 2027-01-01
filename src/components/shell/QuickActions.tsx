"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export function QuickActions({ signedIn, children }: { signedIn: boolean; children: React.ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  useEffect(() => {
    const element = menu.current;
    if (!element) return;
    element.open = false;
    function dismiss(event: Event) {
      if (element?.open && event.target instanceof Node && !element.contains(event.target)) element.open = false;
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [path]);

  return <details ref={menu} className={signedIn ? "portal-actions relative" : "portal-actions relative hidden md:block"}
    onClick={e => {
      if (e.target instanceof Element && e.target.closest("a")) e.currentTarget.open = false;
    }}
    onKeyDown={e => {
      if (e.key === "Escape" && e.currentTarget.open) {
        e.currentTarget.open = false;
        e.currentTarget.querySelector("summary")?.focus();
      }
    }}>
    {children}
  </details>;
}
