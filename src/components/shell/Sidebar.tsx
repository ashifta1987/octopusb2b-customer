"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV } from "./nav";
import type { NavCounts } from "@/lib/counts";
import { Icon } from "./Icon";

/** `counts` is omitted where there is nobody to count for, such as sign-in. */
export function Sidebar({ counts = { requests: null, quotes: null } }: { counts?: NavCounts }) {
  const pathname = usePathname();

  return (
    <aside className="w-[248px] shrink-0 bg-navy text-side-text flex flex-col min-h-screen">
      <div className="p-[14px]">
        {/* The logo is the way home. prefetch={false} so clicking it while
            already on the dashboard refetches rather than replaying a cached
            copy — the "refresh" behaviour people expect of a logo. */}
        <Link
          href="/"
          prefetch={false}
          aria-label="Octopus B2B — go to the dashboard"
          className="block rounded-[10px] bg-white px-3 py-2.5 hover:brightness-95"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/octopus-b2b-logo.jpg"
            alt="Octopus B2B — Global Sourcing, Simplified"
            className="block h-auto w-full"
          />
        </Link>
      </div>

      <nav className="px-2.5 pb-6 flex-1 overflow-y-auto">
        {NAV.map((g, gi) => (
          <div key={gi} className="mb-1">
            {g.group && (
              <div className="px-3 pt-4 pb-1.5 text-[10.5px] font-semibold tracking-[.09em] text-side-group">
                {g.group}
              </div>
            )}
            {g.items.map((it) => {
              const on =
                it.href === "/" ? pathname === "/" : pathname.startsWith(it.href);
              return (
                <Link
                  key={it.href}
                  href={it.href}
                  aria-current={on ? "page" : undefined}
                  className={[
                    // The 3px accent bar is on every item, transparent when
                    // inactive, so the label never shifts sideways.
                    "flex items-center gap-2.5 rounded-[8px] border-l-[3px] py-[7px] pr-3 pl-[13px] text-[13px]",
                    on
                      ? "border-[#4A90E2] bg-navy-active text-white font-semibold"
                      : "border-transparent text-side-text hover:bg-white/[.06]",
                  ].join(" ")}
                >
                  <Icon name={it.label} color={on ? "#FFFFFF" : "#A8A7C2"} />
                  <span className="flex-1 truncate">{it.label}</span>
                  {/* Drawn only when the count is known and non-zero: a badge is
                      a call to act, so a 0 or an unknown shows nothing at all. */}
                  {it.badge && counts[it.badge] ? (
                    <span
                      title={`${counts[it.badge]} waiting on you`}
                      aria-label={`${counts[it.badge]} waiting on you`}
                      className="rounded-full bg-primary px-1.5 text-[10px] font-bold text-white"
                    >
                      {counts[it.badge]}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
  );
}
