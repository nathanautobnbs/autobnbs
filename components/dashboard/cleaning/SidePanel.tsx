"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import Overlay from "../Overlay";

// A panel sliding in from the right (full screen on phones, or a bottom
// sheet with `sheet`), above the site header. Escape or the backdrop
// closes it.
export default function SidePanel({
  title,
  subtitle,
  onClose,
  sheet,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  onClose: () => void;
  // Phones: a sheet up from the bottom instead of the full screen.
  sheet?: boolean;
  children: React.ReactNode;
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    panel.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Overlay>
    <div className={`fixed inset-x-0 top-0 h-dvh z-50 flex justify-end ${sheet ? "items-end sm:items-stretch" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-gray-900/30 touch-exempt" onClick={onClose} aria-hidden />
      <div
        ref={panel}
        tabIndex={-1}
        className={`relative w-full sm:w-[460px] bg-white shadow-2xl flex flex-col outline-none ${
          sheet ? "max-h-[85dvh] rounded-t-2xl sm:max-h-none sm:h-full sm:rounded-none" : "h-full"
        }`}
      >
        <div className="flex items-start gap-3 px-5 py-4 border-b border-gray-200">
          <div className="min-w-0 flex-1">
            <h2 className="font-display font-bold text-lg text-gray-900 truncate">{title}</h2>
            {subtitle && <div className="text-sm text-gray-500 mt-0.5">{subtitle}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-gray-500 hover:bg-gray-100 hover:text-gray-900"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
      </div>
    </div>
    </Overlay>
  );
}
