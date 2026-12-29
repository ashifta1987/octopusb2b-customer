import css from "./BuilderBanner.module.css";

export function BuilderBanner({ channels = false }: { channels?: boolean }) {
  return (
    <section className={css.wrap} aria-label="AI Store Builder">
      <div className={css.banner}>
        <div className={css.copy}>
          <span className={css.eyebrow}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M10 3Q11 12 19 13Q11 14 10 23Q9 14 1 13Q9 12 10 3M19 0Q19.5 5 24 6Q19.5 6.5 19 12Q18 7 14 6Q18 5 19 0"/>
            </svg>
            AI Store Builder
          </span>
          <h2>Turn your products into a storefront.</h2>
          <p>Choose items from My Products, describe your style and preview your catalogue. Checkout stays off.</p>
          <div className={css.links}>
            <a href="/dropship/store-builder">Open builder <span aria-hidden="true">→</span></a>
            {!channels && <a href="/integrations">Shopify setup</a>}
          </div>
        </div>
        <div className={css.art} aria-hidden="true">
          <div className={css.window}>
            <div className={css.chrome}><i/><i/><i/></div>
            <div className={css.shop}><b>Studio Goods</b><span>Collection　 About</span></div>
            <div className={css.picture}/>
          </div>
          <div className={css.swatches}><i/><i/><i/><i/></div>
        </div>
      </div>
    </section>
  );
}
