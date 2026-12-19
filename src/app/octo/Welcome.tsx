"use client";

import Link from "next/link";
import { useState } from "react";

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
    <div className="pt-5 text-center">
      <details>
      <summary className="mb-3 cursor-pointer py-2 text-sm font-semibold text-navy">How do I get started?</summary>
      <div className="flex flex-wrap justify-center gap-2">
        {topics.map(([label], i) => (
          <button key={label} type="button" aria-pressed={choice === i}
            onClick={() => setChoice(choice === i ? null : i)}
            className="rounded-full border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-navy hover:border-navy aria-pressed:border-navy aria-pressed:bg-navy aria-pressed:text-white">
            {label}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {topic && (
          <div className="mt-4 rounded-2xl rounded-tl-sm bg-blue-50 p-4 text-left text-sm leading-6">
            <strong className="text-primary">Octo</strong>
            <p>{topic[1]}</p>
            <Link className="mt-2 inline-block font-semibold text-primary" href={topic[3]}>{topic[2]} →</Link>
          </div>
        )}
      </div>
      </details>
      {guest && <p className="mt-4 text-sm text-slate-600">Have a question about your order? <Link href="/sign-in?next=/octo" className="inline-block font-semibold text-primary underline underline-offset-2">Sign in to chat</Link>.</p>}
    </div>
  );
}
