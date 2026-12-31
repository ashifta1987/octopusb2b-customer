const options = [
  { title:"Octopus Store Builder", host:"Hosted by OctopusB2B", href:"/dropship/store-builder",
    detail:"Choose a country, design with AI, add products and review prices before publishing.", action:"Open Store Builder" },
  { title:"Independent AI Website", host:"Your own hosting", href:"/dropship/connected-sites",
    detail:"Build with ChatGPT or Claude. Connect one or more websites and choose which products each one shows.", action:"Manage websites" },
];
export function StoreChoices({preview=false}:{preview?:boolean}={}){
  return <section aria-label="Store options" className="my-5">
    <p className="mb-4 text-sm text-slate-600">Use either option or both. They share inventory from <a className="font-semibold underline" href="/dropship/pushed?tab=import">My Products</a>. Set prices separately for each store. Checkout is off.</p>
    <div className="grid gap-4 @min-[660px]/workspace:grid-cols-2">
      {options.map((o,i)=><a key={o.href} href={o.href} className={"flex min-w-0 flex-col break-words rounded-2xl border p-5 shadow-sm hover:border-blue-500 focus-visible:outline-2 "+(i?"border-blue-200 bg-blue-50 text-blue-950":"border-slate-800 bg-slate-900 text-white")}>
        <span className={"mb-3 text-xs font-semibold uppercase tracking-wider "+(i?"text-blue-700":"text-blue-200")}>{o.host}</span>
        <h2 className="text-xl font-bold">{o.title}</h2>
        <p className={"mb-5 mt-2 text-sm leading-6 "+(i?"text-slate-700":"text-slate-200")}>{preview && !i ? "Create a store for each market. Use AI for the design and review delivery costs before publishing." : o.detail}</p>
        <span className="mt-auto text-sm font-semibold">{o.action} <span aria-hidden="true">→</span></span>
      </a>)}
    </div>
    {preview && <a className="mt-3 inline-block py-2 font-semibold underline" href="/dropship/stores">Manage saved websites →</a>}
  </section>;
}

