"use client";
import { useState, useEffect, useRef } from "react";
import { creativeName, formats, type Format } from "@/lib/store-marketing";
import { paintArt } from "@/lib/marketing-art";
import type { Design } from "@/lib/store-design";
import type { Promo } from "@/lib/studio-content";
import type { HostedItem } from "@/lib/hosted-store";
import type { Kit } from "@/lib/brand-kit";
import type { Motif } from "@/lib/store-campaign";
import css from "./Marketing.module.css";

type Props = {
  initialFormat?: Format;
  item: HostedItem;
  kit?: Kit;
  motif?: Motif;
  brand: string;
  design: Design;
  logo: string;
  promo: Promo;
  market: string;
  verify: () => Promise<boolean>;
};
export function MarketingArt({
  initialFormat = "banner",
  item,
  kit,
  motif,
  brand,
  design,
  logo,
  promo,
  market,
  verify,
}: Props) {
  const [format, setFormat] = useState<Format>(initialFormat);
  const [price, setPrice] = useState(false);
  const [mark, setMark] = useState(!!logo);
  const [asset, setAsset] = useState<{
    key: string;
    url: string;
    size: number;
  }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [download, setDownload] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const key = JSON.stringify({
    format,
    kit,
    motif,
    price,
    mark,
    brand,
    logo,
    design,
    promo,
    market,
    item,
  });
  const ready = asset?.key === key ? asset : undefined;
  useEffect(() => {
    let active = true,
      url = "";
    setError("");
    setAsset(undefined);
    setDownload("");
    const canvas = document.createElement("canvas");
    paintArt(canvas, {
      brand,
      kit,
      motif,
      design,
      promo,
      logo: mark ? logo : "",
      photo: item.image || "",
      category: item.category,
      format,
      market,
      price: item.priceCents,
      includePrice: price,
    })
      .then((blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setAsset({ key, url, size: blob.size });
      })
      .catch(() => {
        if (active)
          setError(
            "Could not render this image. Check the approved photo, store name and logo.",
          );
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [
    format,
    price,
    mark,
    brand,
    logo,
    design,
    promo,
    market,
    item.category,
    item.image,
    item.priceCents,
    key,
    kit,
    motif,
  ]);
  const downloadArt = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setDownload("");
    try {
      if (!(await verify())) return;
      const link = document.createElement("a");
      link.href = ready.url;
      link.download = creativeName(brand, format);
      document.body.append(link);
      link.click();
      link.remove();
      setDownload("Download requested · " + link.download);
    } finally {
      setBusy(false);
    }
  };
  const { width, height } = formats[format];
  return (
    <section className={css.art} aria-label="Branded marketing images">
      <h3>Marketing images</h3>
      <p>
        {kit
          ? "Using " + kit.name + " · logo, colours and typography."
          : "Using your store name, colours and approved photo."}{" "}
        Downloading leaves your draft unchanged.
      </p>
      <div className={css.sizes} role="group" aria-label="Artwork size">
        {(Object.keys(formats) as Format[]).map((f) => (
          <button
            type="button"
            key={f}
            disabled={busy}
            aria-pressed={format === f}
            onClick={() => setFormat(f)}
          >
            {formats[f].label}
          </button>
        ))}
      </div>
      {ready ? (
        <button
          type="button"
          className={css.view}
          onClick={() => dialog.current?.showModal()}
          aria-label="Enlarge marketing image"
        >
          <img src={ready.url} alt={brand + " · " + promo.heading} />
        </button>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : (
        <p role="status">Preparing artwork…</p>
      )}
      <span>
        {width} × {height} px · PNG
        {ready ? " · " + Math.ceil(ready.size / 1024) + " KB" : ""}
      </span>
      {logo && !kit && (
        <label>
          <input
            type="checkbox"
            checked={mark}
            disabled={busy}
            onChange={(e) => setMark(e.target.checked)}
          />
          Include store logo
        </label>
      )}
      <label>
        <input
          type="checkbox"
          checked={price}
          disabled={busy}
          onChange={(e) => setPrice(e.target.checked)}
        />
        Include current retail price and market
      </label>
      {price && (
        <p>Downloaded prices stay fixed. Export again after a price change.</p>
      )}
      <button type="button" disabled={!ready || busy} onClick={downloadArt}>
        {busy ? "Verifying listing…" : "Download PNG"}
      </button>
      {download && <span role="status">{download}</span>}
      <dialog
        ref={dialog}
        aria-label="Marketing image preview"
        className={css.modal}
      >
        <header>
          <strong>
            {formats[format].label} · {width} × {height}
          </strong>
          <button type="button" onClick={() => dialog.current?.close()}>
            Close image
          </button>
        </header>
        {ready && <img src={ready.url} alt={brand + " · " + promo.heading} />}
      </dialog>
    </section>
  );
}
