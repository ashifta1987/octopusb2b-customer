"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Photo } from "./Photo";

type Props = {
  title: string;
  image?: string | null;
  description?: string | null;
  href?: string;
  compact?: boolean;
  children?: ReactNode;
};

export function ProductSummary({ title, image, description, href, compact, children }: Props) {
  const copy = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  const detail = description?.trim();

  useEffect(() => {
    const node = copy.current;
    if (!node || expanded) return;
    const check = () => setClipped(Array.from(node.children).some(el => el.scrollHeight > el.clientHeight + 1));
    const observer = new ResizeObserver(check);
    observer.observe(node);
    check();
    return () => observer.disconnect();
  }, [expanded, title, detail]);

  const clamp = expanded ? "" : "line-clamp-2";
  return (
    <div data-product-summary="" className={compact
      ? "flex min-w-0 items-start gap-2"
      : "flex min-w-0 items-start gap-3 rounded-xl border border-line bg-white p-3 sm:gap-4 sm:p-4"}>
      <div className={`shrink-0 overflow-hidden rounded-lg border border-line bg-slate-50 ${compact ? "size-12" : "size-16 sm:size-20"}`}>
        {image ? <Photo key={image} src={image} alt={title} sizes={compact ? "48px" : "(min-width:640px) 80px, 64px"} className="h-full w-full bg-white object-contain" />
          : <span className="grid h-full place-items-center text-slate-400" role="img" aria-label="No product photo">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5"/>
              </svg>
            </span>}
      </div>
      <div className="min-w-0 flex-1 whitespace-normal text-left [overflow-wrap:anywhere]">
        <div ref={copy}>
          <div className={`${clamp} font-semibold leading-5 text-heading ${compact ? "text-[13px]" : "text-sm sm:text-base"}`}>
            {href ? <Link className="hover:underline" href={href}>{title}</Link> : title}
          </div>
          {detail && detail !== title && <div className={`${clamp} mt-1 text-[13px] leading-[18px] text-slate-600`}>{detail}</div>}
        </div>
        {(clipped || expanded) && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
          className="min-h-11 sm:min-h-8 text-xs font-semibold text-primary underline underline-offset-2">{expanded ? "Show less" : "Show more"}</button>}
        {children && <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-5 text-slate-600">{children}</div>}
      </div>
    </div>
  );
}
