const options = [
  { title: "Dropship via Shopify", host: "Shopify app", href: "/integrations",
    detail: "Manage products, prices and orders for a connected store. New installs are currently unavailable here.", action: "Open Shopify" },
  { title: "MCP AI Store Builder", host: "Independent website", href: "/dropship/connected-sites/build",
    detail: "Choose your market, products and prices. Build your own dropshipping website with ChatGPT or Claude.", action: "Build my website" },
];

export function StoreChoices() {
  return <section aria-label="Dropshipping options" className="my-5">
    <div className="grid gap-4 @min-[660px]/workspace:grid-cols-2">
      {options.map((o,i)=><a key={o.href} href={o.href} className={"flex min-w-0 flex-col break-words rounded-2xl border p-5 shadow-sm hover:border-blue-500 focus-visible:outline-2 "+(i?"border-blue-200 bg-blue-50 text-blue-950":"border-slate-800 bg-slate-900 text-white")}>
        <span className={"mb-3 text-xs font-semibold uppercase tracking-wider "+(i?"text-blue-700":"text-blue-200")}>{o.host}</span>
        <h2 className="text-xl font-bold">{o.title}</h2>
        <p className={"mb-5 mt-2 text-sm leading-6 "+(i?"text-slate-700":"text-slate-200")}>{o.detail}</p>
        <span className="mt-auto text-sm font-semibold">{o.action} <span aria-hidden="true">→</span></span>
      </a>)}
    </div>
  </section>;
}
