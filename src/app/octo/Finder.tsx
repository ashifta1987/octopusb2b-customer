"use client";

import { useState, type ReactNode } from "react";
import { OctoBanner } from "@/components/OctoBanner";
import Link from "next/link";

const modes = [
  ["Ask Octo", "", "", "💬"],
  ["Products", "/products", "e.g. Stainless steel cookware", "🔍"],
  ["Dropshipping", "/dropship-catalogue", "e.g. USB cables", "🛒"],
  ["Turnkey", "/turnkey", "e.g. Packaging line", "🏭"],
];

export default function Finder({ children, guest }: { children: ReactNode; guest: boolean }) {
  const [index, setIndex] = useState(0);
  const [, path, hint] = modes[index];
  return (
    <section className="mx-auto max-w-5xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <OctoBanner title="Hi, I’m Octo!" subtitle="Find products, plan a project or get help with an order." />
      <div className="p-3 sm:p-6">
        <div
          role="group"
          aria-label="Search mode"
          className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:grid-cols-4"
        >
          {modes.map(([label, , , icon], i) => (
            <button
              key={label}
              type="button"
              aria-pressed={index === i}
              onClick={() => setIndex(i)}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold text-slate-600 transition hover:bg-white aria-pressed:bg-navy aria-pressed:text-white aria-pressed:shadow-sm"
            >
              <span aria-hidden="true">{icon}</span>{label}
            </button>
          ))}
        </div>
        <div hidden={index !== 0}>{children}</div>
        {path && (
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
            {guest && index === 2 && (
              <p className="text-sm text-slate-600">Sign in to see dropship stock and prices.</p>
            )}
          </form>
        )}
      </div>
    </section>
  );
}
