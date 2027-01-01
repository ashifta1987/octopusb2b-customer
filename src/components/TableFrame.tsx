"use client";

import { useEffect, useRef, useState } from "react";

export function TableFrame({ label, children }: { label: string; children: React.ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const check = () => setWide(node.scrollWidth > node.clientWidth + 1);
    const observer = new ResizeObserver(check);
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    check();
    return () => observer.disconnect();
  }, []);
  return <div className="portal-table min-w-0 max-w-full rounded-card border border-line bg-white">
    {wide && <p className="px-3 py-2 text-xs font-semibold text-slate-600">Scroll sideways for more columns ↔</p>}
    <div ref={frame} role={wide ? "region" : undefined} aria-label={wide ? label : undefined}
      tabIndex={wide ? 0 : undefined} className="max-w-full overflow-x-auto rounded-card">
      {children}
    </div>
  </div>;
}
