"use client";

import { useRef, useState } from "react";
import { Photo } from "@/components/catalogue/Photo";
import styles from "./sourcing.module.css";

type Picture = { url: string; alt: string };

export function Gallery({ images, ready }: { images: Picture[]; ready: boolean }) {
  const [index, setIndex] = useState(0);
  const viewer = useRef<HTMLDialogElement>(null);
  const current = images[index];
  const multiple = images.length > 1;

  return (
    <div className={styles.gallery}>
      {current ? (
        <button
          type="button"
          className={styles.hero}
          onClick={() => viewer.current?.showModal()}
          aria-label="Enlarge product photo"
          aria-haspopup="dialog"
        >
          <Photo
            hero
            src={current.url}
            alt={current.alt}
            loading="eager"
            fetchPriority="high"
            sizes="(max-width: 639px) 90vw, (max-width: 1279px) 40vw, 510px"
            className="h-full w-full object-contain"
          />
          <span className={styles.expand} aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
            </svg>
          </span>
        </button>
      ) : (
        <div className={styles.unavailable}>Photo unavailable</div>
      )}
      {ready && (
        <span className="absolute top-3 left-3 rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-800">
          Ready to ship
        </span>
      )}
      {multiple && (
        <div className={styles.thumbs} role="group" aria-label="Product photos">
          {images.map((image, i) => (
            <button
              type="button"
              key={image.url}
              onClick={() => setIndex(i)}
              aria-pressed={i === index}
              aria-label={`Photo ${i + 1} of ${images.length}`}
            >
              <Photo src={image.url} alt="" sizes="64px" className="size-full object-contain" />
            </button>
          ))}
        </div>
      )}
      <dialog
        className={styles.viewer}
        aria-label="Product photos"
        ref={viewer}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div>
          <div className="flex items-center justify-between px-3">
            <strong aria-live="polite">
              Photo {index + 1} of {images.length}
            </strong>
            <button type="button" className="font-semibold" onClick={() => viewer.current?.close()}>
              Close ×
            </button>
          </div>
          {current && (
            <Photo hero src={current.url} sizes="100vw" alt={current.alt} className={styles.fullPhoto} />
          )}
          {multiple && (
            <div className="flex items-center justify-between px-3">
              <button type="button" onClick={() => setIndex((index + images.length - 1) % images.length)}>
                ← Previous
              </button>
              <button type="button" onClick={() => setIndex((index + 1) % images.length)}>
                Next →
              </button>
            </div>
          )}
        </div>
      </dialog>
    </div>
  );
}
