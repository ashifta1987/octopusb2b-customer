import { Shopping, Purchase, CartLink } from "@/components/store-builder/Shopping";
import { StoreTraffic } from "@/components/store-builder/StoreTraffic";
import { StoreCanvas } from "@/components/store-builder/StoreCanvas";
import { notFound } from "next/navigation";
import Link from "next/link";
import { readPublicStore, storefrontMeta } from "@/lib/hosted-store-server";
import { countryLabel, money, storefrontThemes } from "@/lib/hosted-store";
export const dynamic="force-dynamic";
export async function generateMetadata({params}:{params:Promise<{handle:string;index:string}>}){const p=await params;return storefrontMeta(p.handle,p.index);}
export default async function ProductPage({params}:{params:Promise<{handle:string;index:string}>}){
  const {handle,index}=await params;
  if(!/^(?:[1-9]|1[0-9]|20)$/.test(index))notFound();
  const store=await readPublicStore(handle);if(!store)notFound();
  const p=store.products.find(p=>p.index===Number(index));if(!p)notFound();
  if(store.design) return <main><StoreTraffic handle={handle} page="product" slot={p.index} photo={p.image}/><StoreCanvas store={{...store,design:store.design}} handle={handle} detail={p.index}/></main>;
  const t=storefrontThemes[store.theme];
  return <Shopping store={store} handle={handle} root={"/s/"+handle}><main className="min-h-screen" style={{background:t.bg,color:t.ink}}><StoreTraffic handle={handle} page="product" slot={p.index} photo={p.image}/>
    <header className="mx-auto flex max-w-6xl items-center justify-between flex-wrap gap-3 px-6 py-6"><Link className="font-bold" href={"/s/"+handle}>{store.name}</Link><Link className="text-sm underline" href={"/s/"+handle+"#products"}>All products</Link><CartLink/></header>
    <article className="mx-auto grid max-w-6xl gap-8 px-6 pb-16 pt-6 md:grid-cols-2 md:gap-16">
      <div className="grid aspect-square place-items-center overflow-hidden rounded-2xl bg-white">{p.image?<img src={p.image} alt={p.title} className="h-full w-full object-contain" referrerPolicy="no-referrer"/>:<span>Photo unavailable</span>}</div>
      <div className="self-center"><p className="text-sm font-semibold">{p.category}</p><h1 className="mt-3 break-words text-3xl font-bold tracking-tight md:text-5xl">{p.title}</h1><p className="mt-5 text-2xl font-semibold">{money(p.priceCents)}</p><p className="mt-2 text-sm">{p.available?"Available to enquire":"Currently unavailable"} · {countryLabel(store.country)} only</p>
      <Purchase product={p}/>
      {p.description&&<p className="mt-7 whitespace-pre-wrap break-words text-base leading-relaxed">{p.description}</p>}
      {p.available&&<a style={{background:t.accent}} className="mt-8 inline-block rounded-full px-6 py-3 font-semibold text-white" href={"mailto:"+store.email+"?subject="+encodeURIComponent("Product enquiry: "+p.title)}>Enquire about this product</a>}
      <p className="mt-4 text-sm">Checkout is off. Contact the seller to confirm delivery and payment arrangements.</p><Link href={"/s/"+handle+"#contact"} className="mt-4 inline-block text-sm underline">Contact and returns policy</Link></div>
    </article></main></Shopping>;
}
