"use client";

import { useState, type ReactNode } from "react";
import { OctoBanner } from "@/components/OctoBanner";
import Link from "next/link";

const journeys = [
  ["Dropshipping", "Order from 1 unit", "/dropshipping", "M2 6h12v11H8M4 17H2V6m12 4h5l3 4v3h-2m-4 0h-2M8 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0m12 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0"],
  ["Product sourcing", "Browse products", "/sourcing", "M3 10l2-6h14l2 6M4 13v7h16v-7M9 20v-6h6v6M3 10q2 5 6 0 3 5 6 0 4 5 6 0"],
  ["Turnkey", "Explore projects", "/turnkey", "M3 21V7l9-4 9 4v14H3zM8 21v-8h8v8M7 9h10"],
  ["Custom sourcing", "Request a quote", "/rfq", "M5 3h10l4 4v14H5zM9 9h3m-3 4h6m-6 4h4"],
  ["Build your brand", "Start a brand project", "/brand/new", "M3 3h9l9 9-9 9-9-9zM9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0"],
];

const modes = [
  ["Sourcing", "/sourcing", "Search wholesale products"],
  ["Dropshipping", "/dropshipping", "Search stocked products"],
  ["Business setup", "/turnkey", "Search setup projects"],
];

export default function Finder({ children, guest }: { children: ReactNode; guest: boolean }) {
  const [index, setIndex] = useState(0);
  const [, path, hint] = modes[index];
  return (
    <section className="mx-auto max-w-5xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <OctoBanner title="What are you looking for?" subtitle="Search products and projects, or ask Octo." />
      <div className="p-3 sm:p-5">
        <form action={path} method="get" role="search" aria-label="Search a catalogue"
          className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-page p-2">
          <select aria-label="Catalogue" className="min-h-12 w-full rounded-xl border border-line bg-white px-3 font-semibold @min-[640px]/workspace:w-auto"
            value={index} onChange={e=>setIndex(Number(e.target.value))}>
            {modes.map(([label],i)=><option key={label} value={i}>{label}</option>)}
          </select>
          <input id="catalog-search" aria-label={hint} className="min-h-12 w-full min-w-0 @min-[440px]/workspace:flex-1 rounded-xl bg-white px-3"
            type="search" name="q" placeholder={hint} maxLength={80} />
          <button className="min-h-12 w-full rounded-full bg-primary px-6 font-semibold text-white hover:bg-primary-hover @min-[440px]/workspace:w-auto">
            Search
          </button>
        </form>
        {guest && index === 1 && (
          <p className="mb-3 text-sm text-slate-600">Explore dropshipping prices. Sign in at checkout.</p>
        )}
        <div role="group" aria-label="Start a task" className="grid grid-cols-2 gap-2 @min-[760px]/workspace:grid-cols-5">
          {journeys.map(([label, hint, href, icon]) => (
            <Link key={href} href={href} prefetch={false} data-catalogue-title={href === "/dropshipping" ? "dropshipping" : href === "/turnkey" ? "turnkey" : href === "/brand/new" ? undefined : "sourcing"} className="portal-task block min-w-0 group rounded-xl border border-slate-200 bg-slate-50 p-3 text-navy hover:border-indigo-300 hover:bg-indigo-50">
              <span className="mb-2 flex items-center justify-between text-indigo-700">
                <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icon}/></svg>
                <span aria-hidden="true">↗</span>
              </span>
              <strong className="block text-sm leading-5">{label}</strong>
              <span className="mt-1 block text-xs text-slate-600">{hint}</span>
            </Link>
          ))}
        </div>
        {children}
      </div>
    </section>
  );
}
