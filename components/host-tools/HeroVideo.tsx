"use client";

import { useEffect, useRef } from "react";
import { ExampleTag } from "./ToolScreenshot";

// A silent screen recording of the demo account (scripts/screenshots):
// AI Guest Replies sending an AI draft, then the Cleaning Scheduler
// syncing a new booking. Stays on the poster for people who prefer
// reduced motion.
export default function HeroVideo() {
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      if (reduce.matches) el.pause();
      else el.play().catch(() => {});
    };
    apply();
    reduce.addEventListener("change", apply);
    return () => reduce.removeEventListener("change", apply);
  }, []);

  return (
    <figure className="relative">
      <div className="overflow-hidden rounded-2xl bg-white shadow-2xl shadow-gray-900/20 ring-1 ring-gray-900/5">
        <video
          ref={video}
          className="block w-full h-auto"
          width={1120}
          height={700}
          poster="/host-tools/hero-poster.webp"
          muted
          loop
          playsInline
          autoPlay
          preload="metadata"
          aria-label="Example of the Host Tools dashboard: the AI drafts a guest reply and the host sends it, then the Cleaning Scheduler syncs a new booking."
        >
          <source src="/host-tools/hero.webm" type="video/webm" />
        </video>
      </div>
      <div className="absolute -top-2.5 left-5">
        <ExampleTag />
      </div>
      <figcaption className="mt-4 text-center text-xs text-gray-700">
        Example: an AI reply drafted, then a new booking synced and its clean scheduled
      </figcaption>
    </figure>
  );
}
