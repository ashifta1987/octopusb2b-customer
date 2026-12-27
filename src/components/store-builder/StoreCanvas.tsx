import {pageLink,faqEntry,type Slug} from "@/lib/store-pages";
import {Fragment} from 'react';
import {assetUrl,blocks,type Block} from '@/lib/studio-content';
import type { CSSProperties, ReactNode } from "react";
import { themes, styleVars, type Design } from "@/lib/store-design";
import { money, countryLabel, type HostedStore, type HostedItem } from "@/lib/hosted-store";
import css from "./StoreCanvas.module.css";

type Props = {
  store: HostedStore & { design: Design };
  handle?: string;
  detail?: number;
  page?:Slug;
  onPage?:(slug:Slug)=>void;
  onView?: (index: number) => void;
};
export function StoreCanvas({ store, handle, detail, onView,page,onPage }: Props) {
  const d = store.design,
    t = themes.find((x) => x.id === d.preset)!;
  const focus = store.products.find((p) => p.index === detail),
    first = focus ?? store.products[0];
  const menu=store.studio?.pages?.filter(p=>p.enabled)??[];
  const info=menu.find(p=>p.slug===page);
  const root = "/s/" + handle;
  const photo = (p: HostedItem) =>
    p.image ? (
      <img
        src={p.image}
        alt={p.title}
        loading={p !== first ? "lazy" : "eager"}
        referrerPolicy="no-referrer"
      />
    ) : (
      <span>Photo unavailable</span>
    );
  const link = (index: number, children: ReactNode, cl?: string) =>
    handle ? (
      <a className={cl} href={root + (index ? "/p/" + index : "")}>
        {children}
      </a>
    ) : (
      <button type="button" className={cl} onClick={() => onView?.(index)}>
        {children}
      </button>
    );
  const contact = handle ? <a href="#contact">Contact</a> : <span>Contact</span>;
  const groups=[...new Set(store.products.flatMap(p=>p.collections??[]))];
  const sections:Record<Block,ReactNode>=focus?{hero:null,banner:null,story:null,products:null,collections:null}:{
    hero: d.showHero && first && (
              <section className={css.hero}>
                <div className={css.text}>
                  {d.eyebrow && <p className={css.label}>{d.eyebrow}</p>}
                  <h1>{store.name}</h1>
                  {store.headline && <p className={css.lead}>{store.headline}</p>}
                  {link(first.index, "View product ↗", css.cta)}
                </div>
                <div className={css.stage}>
                  <div className={css.image}>{photo(first)}</div>
                </div>
              </section>
            ),
    banner:store.studio?.banner&&<div className={css.banner}><img alt="" src={assetUrl(store.studio.banner,handle)}/></div>,
    story:store.studio?.story&&<section className={css.story}><p>{store.studio.story}</p></section>,
    collections:groups.length>0&&<section className={css.groups}><h2>Collections</h2>
      {groups.map(group=><div key={group}><h3>{group}</h3><div className={css.groupRow}>
       {store.products.filter(p=>p.collections?.includes(group)).map(p=><div key={p.index}>
        {link(p.index,<><div className={css.image}>{photo(p)}</div><span>{p.title}</span><strong>{p.priceCents?money(p.priceCents):"Price pending"}</strong></>,css.groupLink)}
       </div>)}
      </div></div>)}
    </section>,
    products: <section className={css.collection}>
                <div className={css.heading}>
                  <h2>{d.collection || "All products"}</h2>
                  <span className={css.label}>
                    {store.products.length} {store.products.length === 1 ? "item" : "items"}
                  </span>
                </div>
                {d.intro && <p className={css.intro}>{d.intro}</p>}
                <div className={css.grid} data-single={store.products.length === 1 || undefined}>
                  {store.products.map((p) => (
                    <div key={p.index}>
                      {link(
                        p.index,
                        <>
                          <div className={css.image}>{photo(p)}</div>
                          <div className={css.info}>
                            {d.showCategories && <span className={css.label}>{p.category}</span>}
                            <h3>{p.title}</h3>
                            {d.showDetails && <p className={css.excerpt}>{p.description}</p>}
                            <strong>{p.priceCents ? money(p.priceCents) : "Price pending"}</strong>
                            <small>{p.available ? "Available to enquire" : "Currently unavailable"} ↗</small>
                          </div>
                        </>,
                        css.tile,
                      )}
                    </div>
                  ))}
                </div>
              </section>
  };
  const market = countryLabel(store.country) + " · USD";
  return (
    <div className={css.canvas} style={styleVars(d) as CSSProperties} data-layout={t.layout} data-art={t.art}>
      <div className={css.sheet}>
        <header className={css.nav}>
          {link(
            0,
            <>
              {store.studio?.logo ? <img className={css.brandImage} alt="" src={assetUrl(store.studio.logo,handle)}/> : d.mark && <span className={css.mark}>{d.mark}</span>}
              <strong>{store.name}</strong>
            </>,
            css.logo,
          )}
          <span>{focus ? link(0, "All products") : market}</span>
          {!menu.some(p=>p.slug==='contact')&&contact}
        </header>
        {!!menu.length&&<nav className={css.menu} aria-label="Store navigation">
          {link(0,"Home")}
          {menu.map(p=>handle?<a key={p.slug} href={pageLink(handle,p.slug)} aria-current={p===info?"page":undefined}>{p.label}</a>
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
          {info.slug==="contact"&&(handle?<a className={css.email} href={"mailto:"+store.email}>{store.email}</a>:<strong>{store.email||"Add your public support email before publishing."}</strong>)}
          {link(0,"Browse products",css.cta)}
        </article>:focus ? (
          <article className={css.detail}>
            <div className={css.image}>{photo(focus)}</div>
            <div>
              {d.showCategories && <p className={css.label}>{focus.category}</p>}
              <h1>{focus.title}</h1>
              <strong className={css.price}>
                {focus.priceCents ? money(focus.priceCents) : "Price pending"}
              </strong>
              <p>
                {market} · {focus.available ? "Available to enquire" : "Currently unavailable"}
              </p>
              <p className={css.copy}>{focus.description}</p>
              {handle ? (
                <a
                  className={css.cta}
                  href={"mailto:" + store.email + "?subject=" + encodeURIComponent(focus.title)}
                >
                  Contact store ↗
                </a>
              ) : (
                <span className={css.cta}>Contact store ↗</span>
              )}
            </div>
          </article>
        ) : (
          <>
            {(store.studio?.order??blocks).map(b=><Fragment key={b}>{sections[b]}</Fragment>)}
          </>
        )}
        {
          <footer className={css.footer} id={handle ? "contact" : undefined}>
            <div>
              <strong>Contact</strong>
              {handle ? (
                <a href={"mailto:" + store.email}>{store.email}</a>
              ) : (
                <p>{store.email || "Add your support email before publishing."}</p>
              )}
              <p>Catalogue only. This website does not accept orders or payments.</p>
            </div>
            <div>
              <strong>Returns</strong>
              <p className={css.copy}>{store.returns || "Add your returns policy before publishing."}</p>
            </div>
          </footer>
        }
      </div>
    </div>
  );
}
