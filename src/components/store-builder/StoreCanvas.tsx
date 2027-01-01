"use client";
import { Shopping, CardAdd, Purchase, CartLink } from "@/components/store-builder/Shopping";
import {useRef,useState} from "react";
import {browse,initialFilters,type Filters} from "@/lib/store-discovery";
import {pageLink,faqEntry,type Slug} from "@/lib/store-pages";
import {Fragment} from 'react';
import {assetUrl,blocks,type Block} from '@/lib/studio-content';
import type { CSSProperties, ReactNode } from "react";
import { themes, styleVars, type Design } from "@/lib/store-design";
import { money as dollars, countryLabel, type HostedStore, type HostedItem } from "@/lib/hosted-store";
import css from "./StoreCanvas.module.css";

type Props = {
  store: HostedStore & { design: Design };
  handle?: string;
  shoppingPreview?: boolean;
  publicRoot?:string;
  previewMark?:ReactNode;
  privateContacts?: boolean;
  detail?: number;
  page?:Slug;
  onPage?:(slug:Slug)=>void;
  onView?: (index: number) => void;
};
export function StoreCanvas({ store, shoppingPreview, handle, publicRoot, previewMark, detail, onView,page,onPage,privateContacts }: Props) {
  const catalogueOnly=!store.email;
  const profile=store.profile??{};
  const money=(cents:number)=>{
    const rate=Number(profile.rate);
    if(!/^[A-Z]{3}$/.test(profile.currency??"")||profile.currency==="USD"||!Number.isFinite(rate)||rate<=0||rate>1000000)return dollars(cents);
    return dollars(cents)+" (≈ "+profile.currency+" "+(cents*rate/100).toFixed(2)+")";
  };
  const media=(id:string)=>(publicRoot===""?"https://app.octopusb2b.com":"")+assetUrl(id,handle);
  const [selectedPhoto,selectPhoto]=useState<{slot:number;src:string}>();

  const contactText = privateContacts ? "Contact details are hidden in this private preview." : store.email;
  const returnsText = privateContacts ? "Returns information is hidden in this private preview." : store.returns;
  const d = store.design,
    t = themes.find((x) => x.id === d.preset)!;
  const original=store.products.find(p=>p.index===detail);
  const focus = original&&selectedPhoto&&selectedPhoto.slot===original.index&&original.gallery?.includes(selectedPhoto.src)?{...original,image:selectedPhoto.src}:original,
    first = focus ?? store.products[0];
  const menu=store.studio?.pages?.filter(p=>p.enabled)??[];
  const info=menu.find(p=>p.slug===page);
  const [filters,setFilters]=useState<Filters>(initialFilters);
  const [searching,setSearching]=useState(false);
  const [zoom,setZoom]=useState(false);
  const viewer=useRef<HTMLDialogElement>(null);
  const contactArea=useRef<HTMLElement>(null);
  const categories=d.showCategories?[...new Set(store.products.map(p=>p.category).filter(Boolean))]:[];
  const update=(patch:Partial<Filters>)=>setFilters(old=>({...old,...patch}));
  const results=searching?browse(store.products,filters,d.showCategories):store.products;
  const toggle=()=>{if(searching)setFilters(initialFilters);setSearching(!searching)};
  const root = publicRoot ?? ("/s/" + handle);
  const [missing, setMissing] = useState<Set<string>>(() => new Set());
  const hasPhoto = (p: HostedItem) => !!p.image && (handle || !missing.has(p.image));
  const photo = (p: HostedItem) =>
    hasPhoto(p) ? (
      <img
        src={p.image!}
        onError={handle ? undefined : () => setMissing(old => new Set(old).add(p.image!))}
        alt={p.title}
        loading={p !== first ? "lazy" : "eager"}
        referrerPolicy="no-referrer"
      />
    ) : (
      <span className={handle ? undefined : css.noPhoto}>
        {!handle && <svg aria-hidden width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
          <rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="9" r="1.5" /><path d="m4 17 5-4 3 2 4-5 5 6" />
        </svg>}
        Photo unavailable
      </span>
    );
  const link = (index: number, children: ReactNode, cl?: string) =>
    handle ? (
      <a className={cl===css.tile ? cl+" block" : cl} href={index ? root+"/p/"+index : root||"/"}>
        {children}
      </a>
    ) : (
      <button type="button" className={cl} onClick={() => onView?.(index)}>
        {children}
      </button>
    );
  const contact = handle ? <a href="#contact">Contact</a> : <button type="button" onClick={()=>contactArea.current?.scrollIntoView({block:"nearest"})}>Contact</button>;
  const groups=[...new Set(store.products.flatMap(p=>p.collections??[]))];
  const promo=store.studio?.promo;
  const featured=promo&&"slot" in promo?store.products.find(p=>p.index===promo.slot&&p.available&&p.image&&p.priceCents>0):undefined;
  const sections:Record<Block,ReactNode>=focus?{hero:null,banner:null,story:null,products:null,collections:null}:{
    hero: d.showHero && first && (
              <section className={css.hero}>
                <div className={css.text}>
                  {d.eyebrow && <p className={css.label}>{d.eyebrow}</p>}
                  <h1>{store.name}</h1>
                  {store.headline && store.headline.trim().toLowerCase()!==store.name.trim().toLowerCase() && <p className={css.lead}>{store.headline}</p>}
                  {link(first.index, "View product ↗", css.cta)}
                </div>
                <div className={css.stage}>
                  <div className={css.image}>{photo(first)}</div>
                </div>
              </section>
            ),
    banner:<>
      {promo&&featured&&<section className={css.promotion} aria-label="Featured product" data-style={promo.style}>
        <div className={css.pitch}>
          {promo.label&&<p className={css.label}>{promo.label}</p>}
          <h2>{promo.heading}</h2>
          <p className={css.promotedName}>{featured.title}</p>
          <div>{link(featured.index,"View details ↗",css.promoLink)}<strong>{money(featured.priceCents)}</strong></div>
          <CardAdd product={featured}/>
        </div>
        <div className={css.promoPhoto}>{photo(featured)}</div>
      </section>}
      {store.studio?.banner&&<div className={css.banner}><img alt="" src={media(store.studio.banner)}/></div>}
    </>,
    story:store.studio?.story&&<section className={css.story}><p>{store.studio.story}</p></section>,
    collections:groups.length>0&&<section className={css.groups}><h2>Collections</h2>
      {groups.map(group=><div key={group}><h3>{group}</h3><div className={css.groupRow}>
       {store.products.filter(p=>p.collections?.includes(group)).map(p=><div key={p.index} className="flex min-w-0 flex-col">
        {link(p.index,<><div className={css.image}>{photo(p)}</div><span>{p.title}</span><strong>{p.priceCents?money(p.priceCents):"Price pending"}</strong></>,css.groupLink)}
        <CardAdd product={p}/>
       </div>)}
      </div></div>)}
    </section>,
    products: <section className={css.collection} aria-label="Catalogue products">
                <div className={css.heading}>
                  <h2>{d.collection || "All products"}</h2>
                  <span className={css.label}>
                    {results.length} {results.length === 1 ? "item" : "items"}
                  </span>
                </div>
                {d.intro && <p className={css.intro}>{d.intro}</p>}
                <div className={css.grid} data-single={results.length === 1 || undefined}>
                  {results.map((p) => (
                    <div key={p.index} className="flex min-w-0 flex-col">
                      {link(
                        p.index,
                        <>
                          <div className={css.image}>{photo(p)}</div>
                          <div className={css.info}>
                            {d.showCategories && <span className={css.label}>{p.category}</span>}
                            <h3>{p.title}</h3>
                            {d.showDetails && <p className={css.excerpt}>{p.description}</p>}
                            <strong>{p.priceCents ? money(p.priceCents) : "Price pending"}</strong>
                            <small>{p.available ? (handle||shoppingPreview?"View details":catalogueOnly?"View catalogue item":"Available to enquire") : "Currently unavailable"} ↗</small>
                          </div>
                        </>,
                        css.tile,
                      )}
                      <CardAdd product={p}/>
                    </div>
                  ))}
                </div>
              </section>
  };
  const market = countryLabel(store.country) + " · USD";
  const canvas = (
    <div className={css.canvas} style={styleVars(d) as CSSProperties} data-layout={t.layout} data-art={t.art}>
      <div className={css.sheet}>
        <header className={css.nav}>
          {link(
            0,
            <>
              {!handle && previewMark ? previewMark : store.studio?.logo ? <img className={css.brandImage} alt="" src={media(store.studio.logo)}/> : d.mark && <span className={css.mark}>{d.mark}</span>}
              <strong>{store.name}</strong>
            </>,
            css.logo,
          )}
          <span>{focus ? link(0, "All products") : market}</span>
          {!focus&&!info&&<button type="button" className={css.find} aria-expanded={searching} onClick={toggle}>
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
            {searching?"Close search":"Search"}
          </button>}
          {!catalogueOnly&&!menu.some(p=>p.slug==='contact')&&contact}
          <CartLink/>
        </header>
        {profile.announcement&&<p style={{textAlign:"center",padding:"10px",background:d.accent,color:"var(--contrast)"}}>{profile.announcement}</p>}
        {!!menu.length&&<nav className={css.menu} aria-label="Store navigation">
          {link(0,"Home")}
          {menu.map(p=>handle?<a key={p.slug} href={publicRoot!==undefined?root+"/pages/"+p.slug:pageLink(handle,p.slug)} aria-current={p===info?"page":undefined}>{p.label}</a>
           :<button type="button" key={p.slug} aria-current={p===info?"page":undefined} onClick={()=>onPage?.(p.slug)}>{p.label}</button>)}
        </nav>}
        {info?<article className={css.infoPage}>
          <p className={css.label}>{store.name}</p>
          <h1>{info.label}</h1>
          {info.slug==="shipping"&&<strong>Delivery destination · {countryLabel(store.country)}</strong>}
          {info.body.split("\n").map(line=>line.trim()).filter(Boolean).map((line,i)=>{
            const entry=info.slug==="faq"?faqEntry(line):null;
            return entry?<details key={i}><summary>{entry.question}</summary><p>{entry.answer}</p></details>:<p key={i}>{line}</p>;
          })}
          {info.slug==="contact"&&!!store.email&&(handle&&!privateContacts?<a className={css.email} href={"mailto:"+store.email}>{store.email}</a>:<strong>{contactText||"Add your public support email before publishing."}</strong>)}
          {link(0,"Browse products",css.cta)}
        </article>:focus ? (
          <article className={css.detail}>
            {hasPhoto(focus)?<div>
              <button type="button" className={css.zoomPhoto} aria-label="Enlarge product photo" onClick={()=>{setZoom(false);viewer.current?.showModal()}}>
                <span className={css.image}>{photo(focus)}</span><span>Enlarge photo ↗</span>
              </button>
              {!!focus.gallery&&focus.gallery.length>1&&<div style={{display:"flex",flexWrap:"wrap",gap:8,marginTop:12}}>{focus.gallery.map((src,i)=><button type="button" key={src} aria-label={"View photo "+(i+1)} aria-pressed={focus.image===src} style={{width:62,height:62,border:src===focus.image?"2px solid currentColor":"1px solid #ddd",borderRadius:8,overflow:"hidden"}} onClick={()=>selectPhoto({slot:focus.index,src})}><img style={{width:"100%",height:"100%",objectFit:"contain"}} src={src} alt=""/></button>)}</div>}
              <dialog className={css.lightbox} aria-label="Product photo" ref={viewer}>
                <div className={css.photoBar}>
                  <button type="button" aria-pressed={zoom} onClick={()=>setZoom(!zoom)}>{zoom?"Fit photo":"Zoom in"}</button>
                  <button type="button" onClick={()=>viewer.current?.close()}>Close photo</button>
                </div>
                <div className={css.photoScroll} data-zoomed={zoom} tabIndex={0}>{photo(focus)}</div>
              </dialog>
            </div>:<div className={css.image}>{photo(focus)}</div>}
            <div>
              {d.showCategories && <p className={css.label}>{focus.category}</p>}
              <h1>{focus.title}</h1>
              <strong className={css.price}>
                {focus.compareAt&&focus.compareAt>focus.priceCents&&<><del>{money(focus.compareAt)}</del>{" "}</>}{focus.priceCents ? money(focus.priceCents) : "Price pending"}
              </strong>
              <p>
                {market}{!focus.available ? " · Currently unavailable" : !catalogueOnly ? " · Available to enquire" : ""}
              </p>
              {((!handle&&!shoppingPreview)||!focus.available||focus.priceCents<=0)&&!!focus.options?.length&&<p>Options · {focus.options.join(", ")}</p>}
              <Purchase key={focus.index} product={focus}/>
              <p className={css.copy}>{focus.description}</p>
              {!catalogueOnly&&focus.available&&(handle ? (
                <a
                  className={css.cta}
                  href={"mailto:" + store.email + "?subject=" + encodeURIComponent(focus.title)}
                >
                  Contact store ↗
                </a>
              ) : (
                <button type="button" className={css.cta} onClick={()=>contactArea.current?.scrollIntoView({block:"nearest"})}>Contact store ↘</button>
              ))}
            </div>
          </article>
        ) : (
          searching ? <section className={css.searchPanel} aria-label="Search this store">
             <div className={css.findControls}>
               <label>Search products<input type="search" autoFocus maxLength={100} placeholder="Search this store" value={filters.query} onChange={e=>update({query:e.target.value})}/></label>
               {categories.length>1&&<label>Category<select value={filters.category} onChange={e=>update({category:e.target.value})}>
                 <option value="">All categories</option>{categories.map(c=><option key={c}>{c}</option>)}
               </select></label>}
               {groups.length>0&&<label>Collection<select value={filters.collection} onChange={e=>update({collection:e.target.value})}>
                 <option value="">All collections</option>{groups.map(g=><option key={g}>{g}</option>)}
               </select></label>}
               {store.products.length>1&&<label>Sort by<select value={filters.sort} onChange={e=>update({sort:e.target.value as Filters["sort"]})}>
                <option value="featured">Featured</option><option value="price-up">Price, low to high</option><option value="price-down">Price, high to low</option><option value="title">Name, A–Z</option>
               </select></label>}
             </div>
             <div className={css.matchRow}><span role="status">{results.length?results.length+" of "+store.products.length+(store.products.length===1?" product":" products"):"No matching products. Try another search."}</span>
             <button type="button" onClick={()=>setFilters(initialFilters)}>Clear filters</button></div>
             {results.length>0&&sections.products}
          </section> : <>
            {(store.studio?.order??blocks).map(b=><Fragment key={b}>{sections[b]}</Fragment>)}
          </>
        )}
        {
          <footer ref={contactArea} className={css.footer} id={handle ? "contact" : undefined}>
            {catalogueOnly?<div><strong>{store.name}</strong><p>{handle||shoppingPreview?"Checkout preview only. No orders or payments.":"Catalogue only. This website does not accept orders or payments."}</p></div>:<>
            <div>
              <strong>Contact</strong>
              {handle && !privateContacts ? (
                <a href={"mailto:" + store.email}>{store.email}</a>
              ) : (
                <p>{contactText || "Add your support email before publishing."}</p>
              )}
              <p>{handle||shoppingPreview?"Checkout preview only. No orders or payments.":"Catalogue only. This website does not accept orders or payments."}</p>
            </div>
            {(store.returns||privateContacts)&&<div>
              <strong>Returns</strong>
              <p className={css.copy}>{returnsText || "Add your returns policy before publishing."}</p>
            </div>}
            </>}
            {catalogueOnly&&store.returns&&<div><strong>Returns</strong><p className={css.copy}>{returnsText}</p></div>}
            {!privateContacts&&Object.values(profile).some(Boolean)&&<div style={{gridColumn:"1 / -1",display:"grid",gap:10,overflowWrap:"anywhere"}}>
             {profile.business&&<strong>{profile.business}</strong>}
             {["description","address","phone","hours","zone","language"].map(k=>profile[k]&&<p key={k}>{profile[k]}</p>)}
             {/^[+]?[0-9]{7,15}$/.test(profile.whatsapp??"")&&<a href={"https://wa.me/"+profile.whatsapp.replace("+","")}>WhatsApp</a>}
             {["instagram","facebook","social"].map(k=>/^https:\/\//i.test(profile[k]??"")&&<a key={k} rel="noopener noreferrer" href={profile[k]}>{k==="instagram"?"Instagram":k==="facebook"?"Facebook":"Social profile"}</a>)}
             {Object.entries({shipping:"Delivery information",privacy:"Privacy policy",terms:"Terms and conditions",customPage:profile.customTitle||"More information"}).map(([key,name])=>profile[key]&&<details key={key}><summary style={{cursor:"pointer",paddingBlock:8}}>{name}</summary><p style={{whiteSpace:"pre-wrap"}}>{profile[key]}</p></details>)}
            </div>}
          </footer>
        }
      </div>
    </div>
  );
  return handle ? <Shopping key={handle} store={store} handle={handle} root={root}>{canvas}</Shopping> : canvas;
}
