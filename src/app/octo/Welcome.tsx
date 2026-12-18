"use client";

import Link from "next/link";
import { useState } from "react";
import { OctoAvatar } from "@/components/OctoBanner";

const topics = [
  ["Find a product", "Start with the product name, material and quantity. For example, try “stainless steel bottles” in Products, then compare minimum quantities and lead times.", "Explore products", "/products"],
  ["Get a quote", "Tell me what you need, how many units and where they should go. For example, “500 insulated bottles with my logo, delivered to Kochi.” Include your target date if you have one.", "Request a quote", "/rfq"],
  ["Start dropshipping", "First, choose a product and check stock and pricing. Then connect your store and review your selling price before publishing.", "See dropship stock", "/dropship-catalogue"],
  ["Track my order", "Open Orders to check progress. If your order has shipped, open Shipments for the latest carrier update. Keep your order number handy if you need help.", "View shipments", "/shipments"],
  ["Plan a factory", "What would you like to manufacture? Start with your target output per day, available space and budget. Browse turnkey projects to see which production lines fit.", "Explore turnkey projects", "/turnkey"],
];

export default function Welcome({ guest }: { guest: boolean }) {
  const [choice, setChoice] = useState<number | null>(null);
  const topic = choice === null ? null : topics[choice];
  return (
    <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-5 text-center sm:p-8">
      <OctoAvatar className="mx-auto size-16" />
      <h2 className="mt-3 text-lg font-bold text-navy">How can I help today?</h2>
      <p className="mx-auto mb-4 mt-1 max-w-md text-sm leading-6 text-slate-600">Pick a topic and I’ll point you to the right place.</p>
      <div className="flex flex-wrap justify-center gap-2">
        {topics.map(([label], i) => (
          <button key={label} type="button" aria-pressed={choice === i}
            onClick={() => setChoice(choice === i ? null : i)}
            className="rounded-full border border-blue-200 bg-white px-4 py-2.5 text-sm font-semibold text-navy shadow-xs hover:border-navy aria-pressed:border-navy aria-pressed:bg-navy aria-pressed:text-white">
            {label}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {topic && (
          <div className="mx-auto mt-5 flex max-w-xl items-end gap-2.5 text-left">
            <OctoAvatar className="size-8" />
            <div className="rounded-2xl rounded-bl-md border border-slate-200 bg-white px-4 py-3 text-[15px] leading-6 text-navy shadow-xs">
              <strong className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Octo</strong>
              <p className="mt-1">{topic[1]}</p>
              <Link className="mt-2 inline-flex items-center gap-1 rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-white hover:bg-primary-hover" href={topic[3]}>{topic[2]} →</Link>
            </div>
          </div>
        )}
      </div>
      {guest && <p className="mt-5 text-sm text-slate-600">Have a question about your order? <Link href="/sign-in?next=/octo" className="inline-block font-semibold text-primary underline underline-offset-2">Sign in to chat</Link>.</p>}
    </div>
  );
}
