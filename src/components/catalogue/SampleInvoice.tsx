"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";

export type TestInvoice = {
  ref:string; issued:string; product:string; total:number; destination:string; service:string; lines:[string,number][];
};
function usd(c: number) {
  return `US$ ${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
export function SampleInvoice({receipt,productHref}:{receipt:TestInvoice;productHref?:string}) {
  const receiptHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    receiptHeading.current?.focus({ preventScroll: true });
    window.scrollTo(0,0);
  }, []);
    return (
      <article id="sample-receipt" aria-labelledby="receipt-heading" className="mx-auto max-w-2xl break-words rounded-2xl border border-line bg-white p-4 text-sm text-navy shadow-sm sm:p-7">
        <style>{`
          body:has(#sample-receipt) #sample-checkout-intro { display:none }
          @media print {
            body:has(#sample-receipt) *:has(#sample-receipt) > :not(#sample-receipt):not(:has(#sample-receipt)),
            body:has(#sample-receipt) > :not(:has(#sample-receipt)):not(#sample-receipt),
            #sample-receipt .receipt-actions {display:none!important}
            body:has(#sample-receipt), body:has(#sample-receipt) *:has(#sample-receipt) {
              display:block!important; height:auto!important; max-height:none!important; overflow:visible!important;
              padding:0!important; margin:0!important; width:100%!important; background:white!important; position:static!important
            }
            #sample-receipt {border:0;box-shadow:none;padding:0;max-width:none;font-size:10pt;line-height:1.3}
            #sample-receipt section, #sample-receipt footer {break-inside:avoid}
          }
        `}</style>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <img src="/octopus-b2b-logo.jpg" alt="OctopusB2B" width={160} height={42} className="h-auto max-w-full" />
          <span className="rounded-md border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-bold text-blue-900">SANDBOX · TEST INVOICE</span>
        </header>
        <div className="my-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 id="receipt-heading" tabIndex={-1} ref={receiptHeading} className="text-xl font-bold text-emerald-800 outline-none">Test payment confirmed</h1>
            <p className="mt-1">Thank you for trying OctopusB2B!</p>
          </div>
          <strong className="text-2xl tabular-nums">{usd(receipt.total)}</strong>
        </div>
        <p className="rounded-lg bg-[#EFF5FC] p-3">No money was collected. No order or shipment was created.</p>
        <section className="my-5 grid gap-4 sm:grid-cols-2 print:grid-cols-2">
          <div>
            <h2 className="font-bold">Sanford China Co., Limited</h2>
            <address className="mt-1 text-xs not-italic leading-5">Flat/Rm 12, 06/F, Hang Cheong Centre<br/>No. 138 Bedford Road, Tai Kok Tsui<br/>Kowloon, Hong Kong SAR</address>
          </div>
          <div className="min-w-0">
            <h2 className="font-bold">Airwallex test receipt</h2>
            <p className="mt-1 break-all font-mono text-xs">{receipt.ref}</p>
            <p className="mt-2 text-xs">Issued {receipt.issued} (UTC)<br/>Destination · {receipt.destination}</p>
          </div>
        </section>
        <section className="border-y border-line py-4">
          <h2 className="font-bold">{receipt.product}</h2>
          <p className="mt-1 text-xs text-[#425573]">{receipt.service}</p>
          <dl className="mt-4 space-y-2">
            {receipt.lines.map(([label, cents]) => (
              <div key={label} className="flex justify-between gap-2">
                <dt>{label}</dt><dd className="shrink-0 tabular-nums">{usd(cents)}</dd>
              </div>
            ))}
            <div className="flex justify-between border-t border-line pt-3 font-bold">
              <dt>Test total</dt><dd>{usd(receipt.total)}</dd>
            </div>
          </dl>
        </section>
        <footer className="mt-4 text-xs leading-5 text-[#354861]">
          <h2 className="font-bold text-navy">Terms and conditions</h2>
          <ol className="mt-1 list-decimal space-y-1 pl-4">
            <li>This simulation is for testing only. This document is not a tax invoice, a payment demand or proof of funds.</li>
            <li>All amounts are in USD. The quoted delivery service is illustrative. No stock is reserved and no delivery date is promised.</li>
            <li>No refund or return is needed. For help, quote the receipt number and leave out card details.</li>
          </ol>
        </footer>
        <div className="receipt-actions mt-5 flex flex-wrap gap-2 font-semibold">
          <button type="button" onClick={() => window.print()} className="min-h-11 grow rounded-lg bg-navy px-4 py-3 text-white hover:bg-primary-hover">Print or save PDF</button>
          <Link href={productHref ?? "/invoices"} className="grow rounded-lg border border-line px-4 py-3 text-center">{productHref ? "Back to product" : "All invoices"}</Link>
          <Link href="/orders" className="grow rounded-lg border border-line px-4 py-3 text-center">My Orders</Link>
          {productHref && <Link href="/invoices" className="grow rounded-lg border border-line px-4 py-3 text-center">Invoices</Link>}
        </div>
      </article>
    );
  }
