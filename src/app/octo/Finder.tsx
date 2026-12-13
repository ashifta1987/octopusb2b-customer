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
    <section className="rounded-2xl bg-linear-to-br from-navy via-[#122b57] to-[#102145] px-5 py-9 md:px-8 md:py-11">
      <div className="mx-auto max-w-4xl">
        <div className="mb-7 text-center">
          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            <svg aria-hidden="true" viewBox="0 0 48 48" className="mr-3 inline-block size-11 align-middle">
              <path fill="white" d="M8 24a16 16 0 0 1 32 0c0 6 2 8 6 9-1 5-7 6-11 2-1 6-7 8-11 2-4 6-10 4-11-2-4 4-10 3-11-2 4-1 6-3 6-9Z"/>
              <g fill="#142750"><circle cx="18" cy="23" r="2.3"/><circle cx="30" cy="23" r="2.3"/></g>
              <path d="M21 28q3 3 6 0" fill="none" stroke="#142750" strokeWidth="2" strokeLinecap="round"/>
            </svg>
            Hi, I’m Octo!
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-base leading-6 text-blue-100">
            I can help you find products, request quotes, start dropshipping or track an order. Planning a factory? Let’s explore turnkey projects.
          </p>
        </div>
        <div role="group" aria-label="Search mode" className="mb-6 flex flex-wrap justify-center gap-x-4 gap-y-2 sm:gap-x-9">
          {modes.map(([label], i) => (
            <button key={label} type="button" aria-pressed={index === i} onClick={() => setIndex(i)}
              className="border-b-[3px] border-transparent py-2 text-sm font-bold tracking-tight text-blue-200 hover:text-white aria-pressed:border-white aria-pressed:text-white focus-visible:outline-white sm:text-xl">
              {label}{i === 0 && <sup className="ml-1 text-sm text-blue-200">✦</sup>}
            </button>
          ))}
        </div>
        <div className="rounded-3xl shadow-xl shadow-black/15">
          <div className="rounded-3xl bg-white">
            <div hidden={index !== 0}>{children}</div>
            {path && (
              <form key={path} action={path} method="get" role="search" className="p-5">
                <input className="mb-5 w-full rounded-lg p-2 text-lg" type="search" name="q"
                  aria-label={modes[index][0]} placeholder={hint} maxLength={80} />
                <div className="flex items-center justify-between gap-3">
                  <Link className="text-sm font-semibold text-primary" href={path}>Browse all →</Link>
                  <button className="rounded-full bg-navy px-8 py-3 font-semibold text-white hover:bg-primary-hover">Search</button>
                </div>
              </form>
            )}
          </div>
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-blue-100">
          <Link href="/rfq" className="hover:text-white hover:underline focus-visible:outline-white">Request a quote</Link>
          <Link href="/shipments" className="hover:text-white hover:underline focus-visible:outline-white">Track a shipment</Link>
          <Link href="/support/new" className="font-semibold text-white hover:underline focus-visible:outline-white">Contact support →</Link>
        </div>
        {guest && index === 2 && <p className="mt-3 text-center text-sm text-white">Sign in to see dropship stock and prices.</p>}
      </div>
    </section>
  );
}
