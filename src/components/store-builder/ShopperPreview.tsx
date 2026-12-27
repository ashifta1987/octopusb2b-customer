"use client";
import { useRef, useState } from "react";
import { shopperProducts } from "@/app/dropship/store-builder/review-actions";
import type { Draft } from "@/lib/store-builder";
import type { HostedStore } from "@/lib/hosted-store";
import type { Slug } from "@/lib/store-pages";
import type { Design } from "@/lib/store-design";
import type { StudioContent } from "@/lib/studio-content";
import { StoreCanvas } from "./StoreCanvas";
import css from "./Studio.module.css";

const sizes = { Desktop: 1440, Tablet: 768, Phone: 390 };
type Screen = keyof typeof sizes;
type Props = {
  previewMark?:React.ReactNode;
  draft: Draft;
  store: HostedStore & { design: Design; studio: StudioContent };
  ready: boolean;
  disabled: boolean;
  classic: boolean;
};
export function ShopperPreview({
  draft,previewMark,
  store,
  ready,
  disabled,
  classic,
}: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const generation = useRef(0);
  const [check, setCheck] =
    useState<Awaited<ReturnType<typeof shopperProducts>>>();
  const [size, setSize] = useState<Screen>("Desktop");
  const [position, setPosition] = useState<number | Slug>(0);
  const go = (next: number | Slug) => {
    setPosition(next);
    scroll.current?.scrollTo(0, 0);
  };
  const [key, setKey] = useState(0);
  const inspect = async () => {
    const request = ++generation.current;
    if (!modal.current?.open) {
      setSize(
        window.innerWidth <= 600
          ? "Phone"
          : window.innerWidth <= 960
            ? "Tablet"
            : "Desktop",
      );
      modal.current?.showModal();
    }
    setCheck(undefined);
    go(0);
    setKey((k) => k + 1);
    if (!ready) {
      setCheck({
        error:
          "Check the selected products, delivery quotes and selling prices in Store Builder before opening this preview.",
      });
      return;
    }
    const response = await shopperProducts(draft).catch(() => ({
      error: "Could not verify the selection. Try again.",
    }));
    if (request === generation.current) setCheck(response);
  };
  const result = check && "products" in check ? check : undefined;
  const products =
    result?.products.map((item, i) => {
      const id = draft.productIds[i];
      return {
        ...item,
        description: store.studio.copy[id] || item.description,
        collections: store.studio.groups
          .filter((g) => g.ids.includes(id))
          .map((g) => g.title),
      };
    }) ?? [];
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        className={css.expand}
        onClick={inspect}
        aria-label="Open shopper preview"
      >
        Preview ↗
      </button>
      <dialog
        aria-label="Shopper preview"
        className={css.shopper}
        ref={modal}
        onClose={(event) => {
          if (event.target !== event.currentTarget) return;
          generation.current++;
          setCheck(undefined);
        }}
      >
        <div className={css.previewFrame}>
          <header className={css.previewHead}>
            <div>
              <strong>Private preview</strong>
              <span>Checkout off</span>
            </div>
            <div
              role="group"
              aria-label="Preview width"
              className={css.devices}
            >
              {(Object.keys(sizes) as Screen[]).map((label) => (
                <button
                  type="button"
                  key={label}
                  aria-pressed={size === label}
                  onClick={() => {
                    setSize(label);
                    scroll.current?.scrollTo(0, 0);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => modal.current?.close()}>
              Back to editor
            </button>
          </header>
          <div className={css.screen} ref={scroll}>
            {!check ? (
              <p role="status" className={css.notice}>
                Checking My Products and stock…
              </p>
            ) : "error" in check ? (
              <div className={css.notice}>
                <p role="alert">{check.error}</p>
                {ready && (
                  <button type="button" onClick={inspect}>
                    Try again
                  </button>
                )}
              </div>
            ) : (
              <div
                className={css.browser}
                data-device={size}
                style={{ width: sizes[size] }}
              >
                <StoreCanvas previewMark={previewMark}
                  key={key}
                  store={{ ...store, products, checkoutEnabled: false }}
                  detail={typeof position === "number" ? position : undefined}
                  page={typeof position === "string" ? position : undefined}
                  onPage={go}
                  onView={go}
                />
              </div>
            )}
          </div>
          <div className={css.previewFoot}>
            <span role="status">
              {result
                ? (classic ? "Classic approximation · " : "") +
                  products.length +
                  " selected · Stock checked " +
                  new Date(result.checkedAt).toLocaleTimeString()
                : "Preview only"}
            </span>
            {result && (
              <button type="button" onClick={inspect}>
                Recheck stock
              </button>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
