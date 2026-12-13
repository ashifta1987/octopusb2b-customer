"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV } from "./nav";
import { Icon } from "./Icon";

export function Sidebar() {
  const pathname = usePathname();

  const [compact,setCompact] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  useEffect(() => {
    function shortcut(e:KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase()==="k") {
        e.preventDefault(); drawer.current?.close(); router.push("/search");
      }
    }
    window.addEventListener("keydown",shortcut);
    return () => window.removeEventListener("keydown",shortcut);
  },[router]);
  useEffect(()=>{
    drawer.current?.close();
    // Keep signed-out customers on their intended task across authentication.
    function resume(e:MouseEvent) {
      const link=e.target instanceof Element ? e.target.closest('a[href="/sign-in"]') : null;
      if(!link || e.button!==0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || ["/sign-in","/dashboard","/octo","/"].includes(pathname)) return;
      e.preventDefault();
      router.push("/sign-in?next="+encodeURIComponent(pathname+window.location.search));
    }
    document.addEventListener("click",resume,true);
    return ()=>document.removeEventListener("click",resume,true);
  },[pathname,router]);
  const content = (
    <div className="bg-navy text-side-text flex flex-col h-full">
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

      <nav className="px-2.5 pb-20 flex-1 overflow-y-auto">
        {NAV.map((g, gi) => (
          <div key={gi} className="mb-1">
            {g.group && (
              <div className="px-3 pt-4 pb-1.5 text-[10.5px] font-semibold tracking-[.09em] text-side-group">
                {g.group}
              </div>
            )}
            {g.items.map((it) => {
              const on =
                pathname === it.href || pathname.startsWith(it.href + "/");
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
                      ? "border-[#4A90E2] bg-primary text-white font-semibold"
                      : "border-transparent text-side-text hover:bg-white/[.06]",
                  ].join(" ")}
                >
                  <Icon name={it.label} color={on ? "#FFFFFF" : "#A8A7C2"} />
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
    </div>
  );
  return (
    <>
      <aside className={compact ? "hidden" : "sticky top-0 hidden h-dvh w-[248px] shrink-0 lg:block"}>{content}</aside>
      <button type="button" aria-label={compact?"Expand navigation":"Collapse navigation"} aria-expanded={!compact} className="fixed bottom-4 left-3 z-30 hidden rounded border border-blue-300 bg-blue-950 px-3 py-2 text-sm text-white lg:block" onClick={()=>setCompact(!compact)}>{compact?"☰ Menu":"‹ Collapse"}</button>
      <button aria-label="Open navigation" className="fixed top-2 left-2 z-30 rounded bg-blue-950 px-3 py-2 text-white lg:hidden" onClick={()=>drawer.current?.showModal()}>☰</button>
      <dialog ref={drawer} className="fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[290px] max-w-[90vw] bg-navy p-0 backdrop:bg-blue-950/50" onClick={e=>{if(e.target===drawer.current || (e.target as Element).closest("a"))drawer.current?.close()}}>
        <button className="w-full p-3 text-right text-white" onClick={()=>drawer.current?.close()}>Close menu ×</button>
        <div className="h-[calc(100dvh-48px)]">{content}</div>
      </dialog>
    </>
  );
}
