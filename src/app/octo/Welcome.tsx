"use client";

import Link from "next/link";
import { useState } from "react";

const topics = [
  ["Find a product", "Start with the product name, material and quantity. For example, try “stainless steel bottles” in Products, then compare minimum quantities and lead times.", "Explore products", "/products", "bg-blue-50 text-blue-800"],
  ["Get a quote", "Tell me what you need, how many units and where they should go. For example, “500 insulated bottles with my logo, delivered to Kochi.” Include your target date if you have one.", "Request a quote", "/rfq", "bg-violet-50 text-violet-800"],
  ["Start dropshipping", "First, choose a product and check stock and pricing. Then connect your store and review your selling price before publishing.", "See dropship stock", "/dropship-catalogue", "bg-teal-50 text-teal-800"],
  ["Track my order", "Open Orders to check progress. If your order has shipped, open Shipments for the latest carrier update. Keep your order number handy if you need help.", "View shipments", "/shipments", "bg-amber-50 text-amber-900"],
  ["Plan a factory", "What would you like to manufacture? Start with your target output per day, available space and budget. Browse turnkey projects to see which production lines fit.", "Explore turnkey projects", "/turnkey", "bg-rose-50 text-rose-800"],
];

export default function Welcome({ guest }: { guest: boolean }) {
  const [choice, setChoice] = useState<number | null>(null);
  const topic = choice === null ? null : topics[choice];
  return (
    <div className="p-5 sm:p-6">
      <p className="mb-3 font-semibold">What would you like to do today?</p>
      <div className="flex flex-wrap gap-2">
        {topics.map(([label, , , , color], i) => (
          <button key={label} type="button" aria-pressed={choice === i}
            onClick={() => setChoice(choice === i ? null : i)}
            className={color + " rounded-full px-4 py-2.5 text-sm font-semibold hover:brightness-95 aria-pressed:ring-2"}>
            {label}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {topic && (
          <div className="mt-4 rounded-2xl rounded-tl-sm bg-slate-50 p-4 text-sm leading-6">
            <strong className="text-primary">Octo</strong>
            <p>{topic[1]}</p>
            <Link className="mt-2 inline-block font-semibold text-primary" href={topic[3]}>{topic[2]} →</Link>
          </div>
        )}
      </div>
      {guest && <p className="mt-4 text-sm text-slate-600">Sign in above to ask your own question or check a private order.</p>}
    </div>
  );
}
