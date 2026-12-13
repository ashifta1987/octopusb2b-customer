"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";

const modes = [
  ["Ask Octo", "", ""],
  ["Products", "/products", "Search products, e.g. stainless steel cookware"],
  ["Dropshipping", "/dropship-catalogue", "Search dropship stock, e.g. USB cables"],
  ["Turnkey", "/turnkey", "Search business projects, e.g. packaging"],
];

export default function Finder({ children, guest }: { children: ReactNode; guest: boolean }) {
  const [index, setIndex] = useState(0);
  const [, path, hint] = modes[index];
  return (
    <section className="bg-linear-to-br from-violet-100 via-blue-50 to-cyan-100 px-4 py-10 md:py-14">
      <div className="mx-auto max-w-4xl">
        <div className="mb-7 text-center">
          <h1 className="text-3xl font-bold tracking-tight text-heading sm:text-4xl">
            <span aria-hidden="true">🐙 </span>Hi, I’m <span className="bg-linear-to-r from-blue-700 to-violet-600 bg-clip-text text-transparent">Octo!</span>
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-base leading-6 text-slate-700">
            I can help you find products, request quotes, start dropshipping or track an order. Planning a factory? Let’s explore turnkey projects.
          </p>
        </div>
        <div role="group" aria-label="Search mode" className="mb-6 flex flex-wrap justify-center gap-x-4 gap-y-2 sm:gap-x-9">
          {modes.map(([label], i) => (
            <button key={label} type="button" aria-pressed={index === i} onClick={() => setIndex(i)}
              className="border-b-[3px] border-transparent py-2 text-sm font-bold tracking-tight text-heading hover:text-primary aria-pressed:border-primary aria-pressed:text-primary sm:text-2xl">
              {label}{i === 0 && <sup className="ml-1 text-sm text-blue-500">✦</sup>}
            </button>
          ))}
        </div>
        <div className="rounded-[26px] bg-linear-to-r from-blue-600 via-indigo-500 to-cyan-500 p-[2px] shadow-lg shadow-blue-900/10">
          <div className="rounded-3xl bg-white">
            <div hidden={index !== 0}>{children}</div>
            {path && (
              <form key={path} action={path} method="get" role="search" className="p-5">
                <input className="mb-5 w-full rounded-lg p-2 text-lg" type="search" name="q"
                  aria-label={modes[index][0]} placeholder={hint} maxLength={80} />
                <div className="flex items-center justify-between gap-3">
                  <Link className="text-sm font-semibold text-primary" href={path}>Browse all →</Link>
                  <button className="rounded-full bg-primary px-8 py-3 font-semibold text-white hover:bg-primary-hover">Search</button>
                </div>
              </form>
            )}
          </div>
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-slate-600">
          <Link href="/rfq" className="hover:text-primary">Request a quote</Link>
          <Link href="/shipments" className="hover:text-primary">Track a shipment</Link>
          <Link href="/support/new" className="font-semibold text-primary">Contact support →</Link>
        </div>
        {guest && index === 2 && <p className="mt-3 text-center text-sm">Sign in to see dropship stock and prices.</p>}
      </div>
    </section>
  );
}
