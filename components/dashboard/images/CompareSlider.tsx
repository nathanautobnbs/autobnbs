"use client";

import { useRef, useState } from "react";

// Before/after comparison: the "after" photo fills the frame and the
// "before" photo is revealed on the left up to the handle. Drag anywhere on
// the photo (mouse, pen or finger) to move it; a sideways touch drag moves
// the handle while an up-and-down one still scrolls the page. The handle is
// also a real slider for the keyboard and screen readers.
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
  const frame = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const moveTo = (clientX: number) => {
    const box = frame.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    setPosition(Math.min(100, Math.max(0, ((clientX - box.left) / box.width) * 100)));
  };

  return (
    <div
      ref={frame}
      className="relative aspect-[4/3] bg-gray-100 overflow-hidden select-none cursor-ew-resize touch-pan-y"
      onPointerDown={(e) => {
        dragging.current = true;
        try {
          // Keeps the drag going when the finger leaves the photo.
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // The pointer is already gone; the drag still works inside the photo.
        }
        moveTo(e.clientX);
      }}
      onPointerMove={(e) => dragging.current && moveTo(e.clientX)}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- object URL or signed storage link */}
      <img src={afterUrl} alt={`${alt}, ${afterLabel.toLowerCase()}`} className="absolute inset-0 w-full h-full object-contain" draggable={false} />
      {/* eslint-disable-next-line @next/next/no-img-element -- object URL or signed storage link */}
      <img
        src={beforeUrl}
        alt={`${alt}, original`}
        className="absolute inset-0 w-full h-full object-contain"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        draggable={false}
      />

      <div className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_4px_rgba(0,0,0,0.5)] pointer-events-none" style={{ left: `${position}%` }}>
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white shadow-md flex items-center justify-center text-gray-700 text-xs font-bold">
          ⇆
        </div>
      </div>

      <span className="absolute top-2 left-2 rounded-full bg-gray-900/70 text-white text-[10px] font-display font-semibold uppercase tracking-wide px-2 py-0.5 pointer-events-none">
        Before
      </span>
      <span className="absolute top-2 right-2 rounded-full bg-gray-900/70 text-white text-[10px] font-display font-semibold uppercase tracking-wide px-2 py-0.5 pointer-events-none">
        {afterLabel}
      </span>

      {/* For the keyboard and screen readers; pointer input is handled above. */}
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(position)}
        onChange={(e) => setPosition(Number(e.target.value))}
        aria-label={`Compare original and ${afterLabel.toLowerCase()} photo`}
        className="peer absolute inset-0 w-full h-full opacity-0 pointer-events-none"
      />
      {/* The input itself is invisible, so show keyboard focus on the frame. */}
      <div className="pointer-events-none absolute inset-0 ring-inset peer-focus-visible:ring-2 peer-focus-visible:ring-gray-900" />
    </div>
  );
}
