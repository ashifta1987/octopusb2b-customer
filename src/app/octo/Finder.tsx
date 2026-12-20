"use client";

import { useState, type ReactNode } from "react";
import { OctoBanner } from "@/components/OctoBanner";
import Link from "next/link";

const journeys = [
  ["Dropshipping", "Shop from 1 piece", "/dropshipping", "M2 6h12v11H8M4 17H2V6m12 4h5l3 4v3h-2m-4 0h-2M8 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0m12 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0"],
  ["Product sourcing", "Browse products", "/sourcing", "M3 10l2-6h14l2 6M4 13v7h16v-7M9 20v-6h6v6M3 10q2 5 6 0 3 5 6 0 4 5 6 0"],
  ["Turnkey", "Browse business setups", "/turnkey", "M3 21V7l9-4 9 4v14H3zM8 21v-8h8v8M7 9h10"],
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
      <OctoBanner title="Hi, I’m Octo!" subtitle="Find products, plan a project or get help with an order." />
      <div className="p-3 sm:p-5">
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
        <details className="mt-4 border-t border-line pt-3">
          <summary className="cursor-pointer py-1 text-sm font-semibold text-navy">Search a catalogue</summary>
          <select aria-label="Catalogue" className="mt-2 rounded-lg border border-line p-2" value={index} onChange={e=>setIndex(Number(e.target.value))}>
            {modes.map(([label],i)=><option key={label} value={i}>{label}</option>)}
          </select>

          <form key={path} action={path} method="get" role="search" className="pt-5">
            <label className="block text-sm font-semibold" htmlFor="catalog-search">
              Search {modes[index][0]}
            </label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                id="catalog-search"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-3"
                type="search"
                name="q"
                placeholder={hint}
                maxLength={80}
              />
              <button className="rounded-lg bg-primary px-8 py-3 font-semibold text-white hover:bg-primary-hover">
                Search
              </button>
            </div>
            <Link
              className="mt-3 inline-block py-2 text-sm font-semibold text-primary hover:underline"
              href={path}
            >
              Browse all →
            </Link>
            {guest && index === 1 && (
              <p className="text-sm text-slate-600">Explore dropshipping prices. Sign in at checkout.</p>
            )}
          </form>
        </details>
      </div>
    </section>
  );
}
