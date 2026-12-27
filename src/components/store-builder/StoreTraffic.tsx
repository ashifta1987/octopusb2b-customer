"use client";
import { useEffect } from "react";
import { sourceFor, canMeasure } from "@/lib/store-traffic";
import { appUrl } from "@/lib/hosts";
import { photoAllowed } from "@/lib/store-marketing";
import { validHandle } from "@/lib/hosted-store";

// Keep only the current page path in memory for client-side navigation.
let lastStore = "";
export function StoreTraffic({
  handle,
  page,
  slot = 0,
  photo = null,
}: {
  handle: string;
  page: string;
  slot?: number;
  photo?: string | null;
}) {
  useEffect(() => {
    if (
      process.env.NEXT_PUBLIC_PORTAL_ENV !== "production" ||
      !validHandle(handle) ||
      window.top !== window ||
      (page === "product" && (!photo || !photoAllowed(photo)))
    )
      return;
    const source =
      lastStore === handle
        ? "internal"
        : sourceFor(document.referrer, location.origin, handle);
    let timer: number | undefined,
      started = false,
      finished = false;
    const send = (engaged: boolean) => {
      if (!started || finished) return;
      finished = true;
      window.clearTimeout(timer);
      void fetch(appUrl("hq", "/api/v1/store-agent/traffic", "production"), {
        method: "POST",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        keepalive: true,
        redirect: "error",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ handle, page, slot, photo, source, engaged }),
      }).catch(() => {});
    };
    const leave = () => send(false);
    const visible = () => {
      if (document.hidden) {
        leave();
        return;
      }
      if (
        started ||
        finished ||
        !canMeasure({
          visible: document.visibilityState === "visible",
          prefetch: !!(document as Document & { prerendering?: boolean })
            .prerendering,
          gpc: (navigator as Navigator & { globalPrivacyControl?: boolean })
            .globalPrivacyControl,
          dnt: navigator.doNotTrack,
          bot: /bot\b|crawler|spider|headless|lighthouse/i.test(
            navigator.userAgent,
          ),
        })
      )
        return;
      started = true;
      lastStore = handle;
      timer = window.setTimeout(() => send(true), 10000);
    };
    const act = (e: Event) => {
      if (
        e.isTrusted &&
        e.target instanceof Element &&
        e.target.closest("a,button,select,input")
      )
        send(true);
    };
    document.addEventListener("click", act, true);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pagehide", leave);
    const init = window.setTimeout(visible, 0);
    return () => {
      window.clearTimeout(init);
      window.clearTimeout(timer);
      document.removeEventListener("click", act, true);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [handle, page, slot, photo]);
  return null;
}
