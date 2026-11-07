"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";

// Full-screen overlays (chat panels, dialogs) render straight into <body>.
// Inside the dashboard, a parent's space-y margin pushed them down the
// screen (a margin applies to fixed elements too). While one is open, the
// page behind it doesn't scroll, so on a phone only the overlay moves.
export default function Overlay({ children }: { children: React.ReactNode }) {
  useEffect(() => lockPageScroll(), []);
  return createPortal(<div className="touch-targets">{children}</div>, document.body);
}

// Stops the page scrolling; returns the undo. Nested locks unwind in order.
export function lockPageScroll(): () => void {
  const { style } = document.body;
  const previous = style.overflow;
  style.overflow = "hidden";
  return () => {
    style.overflow = previous;
  };
}
