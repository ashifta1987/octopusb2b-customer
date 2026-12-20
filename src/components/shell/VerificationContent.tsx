"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, type SyntheticEvent } from "react";
import { verificationNotice } from "./verification-notice";

const catalogues = [
  { key: "sourcing", name: "Sourcing", href: "/sourcing", match: /^\/(sourcing|products|cart|rfq|quotes)(\/|$)/ },
  { key: "dropshipping", name: "Dropshipping", href: "/dropshipping", match: /^\/(dropship|dropshipping|dropship-catalogue)(\/|$)/ },
  { key: "turnkey", name: "Turnkey", href: "/turnkey", match: /^\/(turnkey|turnkey-projects)(\/|$)/ },
];

export function VerificationContent({ status, owner, children }: {
  status: string | null; owner: boolean; children: React.ReactNode;
}) {
  const path = usePathname();
  const section = catalogues.find(c => c.match.test(path));
  const showCatalogues = /^\/(dashboard|octo|search|products|sourcing|dropshipping|dropship-catalogue|turnkey|dropship|requests|quotes|orders|turnkey-projects|cart)\/?$/.test(path);
  const dialog = useRef<HTMLDialogElement>(null);
  const notice = status ? verificationNotice(status, owner) : null;

  // UX only. Server authorisation is independent of the browser.
  function intercept(event: SyntheticEvent) {
    if (!notice || !(event.target instanceof Element)) return;
    const target = event.target;
    const marked = event.type === "submit" ? target.matches("form[data-kyc]") :
      target.closest("button[data-kyc], form[data-kyc] button[type=submit], form[data-kyc] button:not([type])");
    if (!marked) return;
    event.preventDefault();
    event.stopPropagation();
    dialog.current?.showModal();
  }

  const action = notice && <Link className="inline-flex shrink-0 items-center rounded-md bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800" href={notice.href}>{notice.link}</Link>;
  return <main data-journey={section?.key} className="customer-content mx-auto w-full max-w-[1600px] flex-1 p-4 lg:p-6"
    onClickCapture={intercept} onSubmitCapture={intercept}>
    {notice && /^\/(?:octo|dashboard|cart|rfq|quotes|orders|wallet|shipments|warehouse|pay|integrations|brand|dropship|turnkey-projects|plan)(?:\/|$)/.test(path) && <section role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
      <div><h2 className="font-semibold">{notice.title}</h2>
        <p className="mt-1">{notice.body} You can keep exploring Octopus.</p>
      </div>
      {action}
    </section>}
    {showCatalogues && (
      <nav aria-label="Shop by service" className="service-nav">
        {catalogues.map(c => (
          <Link key={c.key} href={c.href} prefetch={false} data-catalogue-title={c.key}
            aria-current={section === c && [c.href, "/products", "/dropship-catalogue"].includes(path) ? "page" : undefined}>
            {c.name}
          </Link>
        ))}
      </nav>
    )}
    {children}
    {notice && <dialog ref={dialog} aria-labelledby="verification-heading" aria-describedby="verification-body"
      className="fixed inset-0 m-auto w-[min(92vw,440px)] rounded-lg border border-slate-200 bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/50">
      <h2 id="verification-heading" className="text-lg font-semibold text-blue-950">{notice.title}</h2>
      <div id="verification-body" className="my-4 space-y-2 text-sm leading-6">
        <p>Your business must be verified before you can continue. Nothing was submitted.</p>
        <p>{notice.body}</p>
        <p>Save any unfinished work before leaving this page.</p>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="rounded-md border border-slate-300 px-3 py-2 text-sm" onClick={() => dialog.current?.close()}>Keep exploring</button>
        {action}
      </div>
    </dialog>}
  </main>;
}
