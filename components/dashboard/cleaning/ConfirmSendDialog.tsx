"use client";

import { useEffect, useId, useRef } from "react";
import { Send } from "lucide-react";
import type { Cleaner } from "@/lib/cleaning/types";
import { primaryButton, secondaryButton } from "./ui";
import Overlay from "../Overlay";

// In-page confirmation before a job email goes out. Focus starts on
// Cancel, so a stray Enter never sends; Escape or the backdrop cancels.
export default function ConfirmSendDialog({
  cleaner,
  onCancel,
  onSend,
}: {
  cleaner: Cleaner;
  onCancel: () => void;
  onSend: () => void;
}) {
  const titleId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  // A ref, so a parent re-render with a new callback doesn't re-run the
  // effect below (which would steal focus back to Cancel).
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancelRef.current();
      // Keep Tab inside the dialog.
      if (e.key === "Tab" && dialogRef.current) {
        const buttons = dialogRef.current.querySelectorAll<HTMLButtonElement>("button");
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previous?.focus();
    };
  }, []);

  return (
    <Overlay>
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-gray-900/40" onClick={onCancel} aria-hidden />
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-sm rounded-2xl bg-white border border-pink-200 shadow-2xl p-6"
      >
        <div className="w-11 h-11 rounded-xl bg-gold-600 flex items-center justify-center mb-4">
          <Send size={20} className="text-gray-900" />
        </div>
        <h2 id={titleId} className="font-display font-bold text-lg text-gray-900 leading-snug">
          Send this cleaning job to {cleaner.name} at {cleaner.email}?
        </h2>
        <div className="mt-6 flex justify-end gap-2">
          <button ref={cancelRef} type="button" onClick={onCancel} className={secondaryButton}>
            Cancel
          </button>
          <button type="button" onClick={onSend} className={primaryButton}>
            <Send size={15} /> Send
          </button>
        </div>
      </div>
    </div>
    </Overlay>
  );
}
