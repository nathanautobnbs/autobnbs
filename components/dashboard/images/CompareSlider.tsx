"use client";

import { useState } from "react";

// Before/after comparison: the "after" photo fills the frame and the
// "before" photo is revealed on the left up to the handle. A native range
// input sits over the whole image, so dragging anywhere (or the arrow
// keys) moves the handle, and screen readers get a proper slider.
export default function CompareSlider({
  beforeUrl,
  afterUrl,
  afterLabel,
  alt,
}: {
  beforeUrl: string;
  afterUrl: string;
  afterLabel: string;
  alt: string;
}) {
  const [position, setPosition] = useState(50);

  return (
    <div className="relative aspect-[4/3] bg-gray-100 overflow-hidden select-none">
      {/* eslint-disable-next-line @next/next/no-img-element -- local object URLs */}
      <img src={afterUrl} alt={`${alt}, ${afterLabel.toLowerCase()}`} className="absolute inset-0 w-full h-full object-contain" draggable={false} />
      {/* eslint-disable-next-line @next/next/no-img-element -- local object URLs */}
      <img
        src={beforeUrl}
        alt={`${alt}, original`}
        className="absolute inset-0 w-full h-full object-contain"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        draggable={false}
      />

      <div className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_4px_rgba(0,0,0,0.5)] pointer-events-none" style={{ left: `${position}%` }}>
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white shadow-md flex items-center justify-center text-gray-700 text-xs font-bold">
          ⇆
        </div>
      </div>

      <span className="absolute top-2 left-2 rounded-full bg-gray-900/70 text-white text-[10px] font-display font-semibold uppercase tracking-wide px-2 py-0.5 pointer-events-none">
        Before
      </span>
      <span className="absolute top-2 right-2 rounded-full bg-gray-900/70 text-white text-[10px] font-display font-semibold uppercase tracking-wide px-2 py-0.5 pointer-events-none">
        {afterLabel}
      </span>

      <input
        type="range"
        min={0}
        max={100}
        value={position}
        onChange={(e) => setPosition(Number(e.target.value))}
        aria-label={`Compare original and ${afterLabel.toLowerCase()} photo`}
        className="peer absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
      />
      {/* The input itself is invisible, so show keyboard focus on the frame. */}
      <div className="pointer-events-none absolute inset-0 ring-inset peer-focus-visible:ring-2 peer-focus-visible:ring-gray-900" />
    </div>
  );
}
