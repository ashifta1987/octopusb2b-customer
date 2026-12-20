"use client";

import { useRef, useState } from "react";

export function SetupGuide() {
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  function play() {
    const player = video.current;
    if (!player) return;
    // Keep the native controls available even if the browser blocks the first play.
    setStarted(true);
    player.focus();
    void player.play().catch(() => player.focus());
  }

  return (
    <div className="relative aspect-video overflow-hidden rounded-xl bg-[#081839]">
      <video ref={video} controls playsInline preload="none" width="960" height="540"
        poster="/shopify-guide.webp" className="block h-full w-full" onPlay={() => setStarted(true)}
        tabIndex={started ? 0 : -1} aria-label="Shopify setup in five steps, silent video with on-screen instructions">
        <source src="/shopify-guide.mp4" type="video/mp4" />
        Read the setup steps below.
      </video>
      {!started && <button type="button" onClick={play}
        className="absolute inset-0 block h-full w-full bg-cover bg-center focus-visible:outline-offset-[-4px]"
        style={{backgroundImage:"url(/shopify-guide.webp)"}} aria-label="Play Shopify setup guide, 36 seconds" />}
    </div>
  );
}
