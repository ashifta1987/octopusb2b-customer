import { Shopping, CardAdd, CartLink } from "@/components/store-builder/Shopping";
import { StoreTraffic } from "@/components/store-builder/StoreTraffic";
import { StoreCanvas } from "@/components/store-builder/StoreCanvas";
import { notFound } from "next/navigation";
import Link from "next/link";
import { readPublicStore, storefrontMeta } from "@/lib/hosted-store-server";
import { countryLabel, money, storefrontThemes } from "@/lib/hosted-store";

export const dynamic = "force-dynamic";
export async function generateMetadata({params}:{params:Promise<{handle:string}>}){const p=await params;return storefrontMeta(p.handle);}
export default async function Storefront({params}:{params:Promise<{handle:string}>}) {
  const {handle} = await params;
  const store=await readPublicStore(handle); if(!store) notFound();
  if(store.design) return <main><StoreTraffic handle={handle} page="home" /><StoreCanvas store={{...store,design:store.design}} handle={handle} /></main>;
  const t=storefrontThemes[store.theme];
  return <Shopping store={store} handle={handle} root={"/s/"+handle}><main className="min-h-screen" style={{background:t.bg,color:t.ink}}><StoreTraffic handle={handle} page="home"/>
    <header className="border-b border-black/10"><div className="mx-auto flex max-w-6xl items-center justify-between flex-wrap gap-3 px-6 py-6"><strong className="text-xl tracking-tight">{store.name}</strong><a href="#contact" className="text-sm font-semibold underline">Contact</a><CartLink/></div></header>
    <section className="mx-auto max-w-6xl px-6 py-14 md:py-24"><p className="text-sm font-semibold uppercase tracking-widest">Discover the collection</p><h1 className="mt-4 max-w-3xl text-5xl font-bold tracking-tight md:text-7xl">{store.name}</h1>{store.headline&&<p className="mt-5 max-w-xl text-xl">{store.headline}</p>}<a href="#products" className="mt-8 inline-block rounded-full px-6 py-3 font-semibold text-white" style={{background:t.accent}}>Browse products</a></section>
    <section id="products" className="mx-auto max-w-6xl px-6 pb-16"><div className="flex flex-wrap items-end justify-between gap-2 border-b border-black/10 pb-4"><h2 className="text-2xl font-bold">Shop the collection</h2><span className="text-sm">Selling to {countryLabel(store.country)} · USD</span></div>
      <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">{store.products.map(p=><article key={p.index} className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-black/10 bg-white text-slate-900"><Link href={"/s/"+handle+"/p/"+p.index} className="group block">
        <div className="grid aspect-square place-items-center bg-[#f4f4f1]">{p.image?<img src={p.image} alt={p.title} className="h-full w-full object-contain" loading="lazy" referrerPolicy="no-referrer"/>:<span className="text-sm text-slate-500">Photo unavailable</span>}</div>
        <div className="p-5"><p className="text-xs text-slate-500">{p.category}</p><h3 className="mt-1 font-semibold leading-snug group-hover:underline">{p.title}</h3><p className="mt-3 font-bold">{money(p.priceCents)}</p><p className="mt-2 text-sm text-slate-600">{p.available?"View details":"Currently unavailable"}</p></div>
      </Link><div className="mt-auto px-5"><CardAdd product={p}/></div></article>)}</div>
    </section>
    <footer id="contact" className="border-t border-black/10 bg-white"><div className="mx-auto grid max-w-6xl gap-8 px-6 py-10 md:grid-cols-2"><div><h2 className="text-lg font-semibold">Contact</h2><a className="mt-2 block break-all underline" href={"mailto:"+store.email}>{store.email}</a><p className="mt-3 text-sm">Online checkout is not enabled. Contact the store to confirm delivery and availability; no payment is collected here.</p></div><div><h2 className="text-lg font-semibold">Returns policy</h2><p className="mt-2 whitespace-pre-wrap break-words text-sm">{store.returns}</p></div></div></footer>
  </main></Shopping>;
}
