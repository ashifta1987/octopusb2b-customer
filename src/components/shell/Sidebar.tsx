"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV, menuFor } from "./nav";
import { Icon } from "./Icon";

export function Sidebar() {
  const pathname = usePathname();

  const active = menuFor(pathname);
  return (
    <aside className="w-[248px] shrink-0 bg-navy text-side-text flex flex-col min-h-screen">
      <div className="p-[14px]">
        {/* The logo is the way home. prefetch={false} so clicking it while
            already on Ask Octo refetches rather than replaying a cached
            copy — the "refresh" behaviour people expect of a logo. */}
        <Link
          href="/octo"
          prefetch={false}
          aria-label="Octopus B2B — go to Ask Octo"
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

      <nav aria-label="Customer menu" className="px-2.5 pb-6 flex-1 overflow-y-auto">
        {NAV.map((g, gi) => (
          <div key={gi} className="mb-1">
            {g.group && (
              <div className="mb-1.5 mt-4 rounded-md border border-[#4c659a] bg-[#233d70] px-3 py-1.5 text-[11px] font-bold tracking-[.09em] text-blue-50">
                {g.group}
              </div>
            )}
            {g.items.map((it) => {
              const on = active === it.href;
              return (
                <Link
                  key={it.href}
                  href={it.href}
                  aria-current={on ? "page" : undefined}
                  className="portal-tile mb-1 flex min-h-9 items-center gap-2.5 px-3 py-1.5 text-[13px]"
                >
                  <Icon name={it.label} color={on ? "#FFFFFF" : "#bed6ff"} />
                  <span className="flex-1 truncate">{it.label}</span>
                  {it.href === "/octo" && <span className="text-xs">Support</span>}
                  {it.badge && (
                    <span className="rounded-full bg-primary px-1.5 text-[10px] font-bold text-white">
                      {it.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
  );
}
