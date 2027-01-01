"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type NavItem, NAV, sectionFor, matchesPage } from "./nav";
import { Icon } from "./Icon";

// Keep My Stores as one global search result. Its shortcuts belong to the rail.
const storeLinks: NavItem[] = [
  { href: "/dropship/connected-sites/build", label: "MCP AI Store Builder" },
  { href: "/dropship/pushed?tab=import", label: "My Products" },
  { href: "/dropship/connected-sites", label: "Connected websites" },
];
const rail = NAV.map(group=>({
  ...group, items: group.items.flatMap(item=>item.href==="/dropship" ? [item,...storeLinks] : [item]),
}));

export function Sidebar({signedIn}: {signedIn: boolean}) {
  const pathname = usePathname();

  const selected=storeLinks.find(item=>item.href.split("?")[0]===pathname)?.href ?? sectionFor(pathname).href;
  const [closed,setClosed]=useState<string[]>(() => rail.flatMap(({ group, items }) =>
    group && !["Home", "Catalogues", "Commerce", "Sourcing"].includes(group) &&
    !items.some(item => item.href === selected) ? [group] : []
  ));
  const [filter, setFilter] = useState("");
  const filtering = Boolean(filter.trim());
  const visible = filtering ? rail.map(group => ({
    ...group, items: group.items.filter(item => matchesPage(item,group.group,filter)),
  })).filter(group => group.items.length) : rail;
  // Leave room for the form and summary on laptops.
  const focused = /^\/(?:rfq|cart|turnkey-projects\/new|(?:dropshipping|dropship-catalogue)\/[^/]+\/sample(?:\/checkout)?)\/?$/.test(pathname);
  const [preference,setCompact] = useState<boolean | null>(null);
  const compact = preference ?? focused;
  const drawer = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const activeGroup = rail.find(g=>g.items.some(i=>i.href===selected))?.group;
  useEffect(()=>{
    if(activeGroup)setClosed(current=>current.filter(group=>group!==activeGroup));
  },[activeGroup,pathname]);
  useEffect(() => {
    function shortcut(e:KeyboardEvent) {
      if (!e.defaultPrevented && !document.querySelector("dialog[open]") && (e.metaKey || e.ctrlKey) && e.key.toLowerCase()==="k") {
        e.preventDefault();
        document.querySelector<HTMLAnchorElement>('header a[href="/search"]')?.click();
      }
    }
    window.addEventListener("keydown",shortcut);
    return () => window.removeEventListener("keydown",shortcut);
  },[router]);
  useEffect(()=>{
    drawer.current?.close();
    setFilter("");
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
    <div className="customer-rail bg-navy text-side-text flex flex-col h-full">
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

      <div className="px-3 pb-2">
        <input type="search" value={filter} onChange={e=>setFilter(e.target.value)}
          onKeyDown={e=>{
            if (e.key === "Escape" && filter) { e.preventDefault(); setFilter(""); }
            if (e.key === "Enter" && filtering && visible.length === 1 && visible[0].items.length === 1) {
              e.currentTarget.closest(".customer-rail")?.querySelector<HTMLAnchorElement>("nav a")?.click();
              drawer.current?.close();
              setFilter("");
            }
          }}
          aria-label="Find a page" placeholder="Find a page" autoComplete="off"
          className="min-h-11 w-full rounded-lg border border-white/25 bg-white/10 px-3 text-base text-white placeholder:text-blue-100 lg:text-sm" />
        {filtering && <p role="status" className="mt-2 px-1 text-xs text-blue-100">{visible.flatMap(g=>g.items).length===1 ? "1 matching page · Enter to open" : visible.length ? `${visible.flatMap(g=>g.items).length} matching pages` : "No matching pages"}</p>}
      </div>
      {filtering && !visible.length && <button type="button" className="mx-3 mb-2 min-h-11 rounded-lg bg-white/10 text-sm font-semibold" onClick={e=>{setFilter("");e.currentTarget.closest(".customer-rail")?.querySelector<HTMLInputElement>("input")?.focus()}}>Clear search</button>}
      <nav aria-label="Customer workspace" className="px-2.5 pb-3 min-h-0 flex-1 overflow-y-auto" ref={node=>{ if(node){const item=node.querySelector('[aria-current="page"]');if(item && item instanceof HTMLElement && item.offsetTop>node.scrollTop+node.clientHeight) node.scrollTop=item.offsetTop-100;} }}>
        {visible.map((g) => (
          <div key={g.group} className="mb-1">
            {filtering && g.group && <p className="px-3 pt-3 text-xs font-semibold text-blue-200">{g.group}</p>}
            {!filtering && g.group && (
              <button type="button" aria-expanded={!closed.includes(g.group)} onClick={()=>setClosed(old=>old.includes(g.group!)?old.filter(x=>x!==g.group):[...old,g.group!])}
                className="flex w-full items-center justify-between px-3 pt-3 pb-1.5 text-[11px] uppercase font-bold tracking-[.1em] text-side-group hover:text-white">
                {g.group}<span aria-hidden>{closed.includes(g.group)?"+":"−"}</span>
              </button>
            )}
            {(filtering || !g.group || !closed.includes(g.group)) && g.items.map((it) => {
              const on =
                selected === it.href;
              return (
                <Link
                  key={it.href} data-store-link={storeLinks.includes(it) || undefined}
                  href={it.href} prefetch={false} onClick={()=>setFilter("")}
                  aria-current={on ? "page" : undefined}
                  className={[
                    // The 3px accent bar is on every item, transparent when
                    // inactive, so the label never shifts sideways.
                    "flex items-center gap-2.5 rounded-[8px] border-l-[3px] py-[7px] pr-3 pl-[13px] text-[15px] font-semibold",
                    on
                      ? "border-[#4A90E2] bg-primary text-white"
                      : "border-transparent text-side-text hover:bg-white/[.06]",
                  ].join(" ")}
                >
                  <Icon name={it.label} color={on ? "#FFFFFF" : "#A8A7C2"} />
                  <span className="min-w-0 flex-1 break-words leading-5">{it.label}</span>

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
      {signedIn && <button type="button" aria-label="Collapse navigation" aria-expanded="true"
        className="hidden shrink-0 border-t border-white/15 px-6 py-3 text-left text-sm text-white hover:bg-white/10 lg:block"
        onClick={()=>setCompact(true)}>‹ Collapse menu</button>}
    </div>
  );
  return (
    <>
      <a className="portal-skip" href="#portal-content">Skip to content</a>
      {signedIn && <aside data-expanded={!compact} className={`sticky top-0 hidden h-dvh shrink-0 bg-navy lg:block ${compact ? "w-14" : "w-[232px]"}`}>
        {compact ? <button type="button" aria-label="Expand navigation" title="Expand navigation"
          aria-expanded="false" className="flex min-h-20 w-14 flex-col items-center justify-center gap-1 text-xl text-white hover:bg-white/10"
          onClick={()=>setCompact(false)}>☰<span className="text-xs font-semibold">Menu</span></button> : content}
      </aside>}
      <button type="button" aria-haspopup="dialog" aria-label="Open navigation"
        className={`absolute top-2 left-2 z-30 size-12 rounded-lg bg-navy text-white ${signedIn ? "lg:hidden" : ""}`} onClick={()=>{drawer.current?.showModal();drawer.current?.querySelector('[aria-current="page"]')?.scrollIntoView({block:"nearest"});}}>☰</button>
      <dialog aria-label="Customer menu" onClose={()=>setFilter("")} ref={drawer} className="fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[290px] max-w-[90vw] bg-navy p-0 backdrop:bg-blue-950/50" onClick={e=>{if(e.target===drawer.current || (e.target as Element).closest("a"))drawer.current?.close()}}>
        <button className="w-full p-3 text-right text-white" onClick={()=>drawer.current?.close()}>Close menu ×</button>
        <div className="h-[calc(100dvh-48px)]">{content}</div>
      </dialog>
    </>
  );
}
