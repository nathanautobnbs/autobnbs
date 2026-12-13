"use client";

import { useEffect, useId, useRef } from "react";
import { Send, type LucideIcon } from "lucide-react";
import type { Cleaner } from "@/lib/cleaning/types";
import { primaryButton, secondaryButton } from "./ui";
import Overlay from "../Overlay";

// In-page confirmation before a job email goes out. Focus starts on
// Cancel, so a stray Enter never sends; Escape or the backdrop cancels.
export default function ConfirmSendDialog({ cleaner, onCancel, onSend }: { cleaner: Cleaner; onCancel: () => void; onSend: () => void }) {
  return (
    <ConfirmDialog
      title={`Send this cleaning job to ${cleaner.name} at ${cleaner.email}?`}
      confirmLabel="Send"
      icon={Send}
      onCancel={onCancel}
      onConfirm={onSend}
    />
  );
}

// The same dialog for any question. Without onConfirm it only explains
// (a Close button).
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  icon: Icon,
  onCancel,
  onConfirm,
}: {
  title: string;
  children?: React.ReactNode;
  confirmLabel?: string;
  icon: LucideIcon;
  onCancel: () => void;
  onConfirm?: () => void;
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
          <Icon size={20} className="text-gray-900" />
        </div>
        <h2 id={titleId} className="font-display font-bold text-lg text-gray-900 leading-snug">
          {title}
        </h2>
        {children && <div className="mt-3 text-sm text-gray-700 space-y-2">{children}</div>}
        <div className="mt-6 flex justify-end gap-2">
          <button ref={cancelRef} type="button" onClick={onCancel} className={secondaryButton}>
            {onConfirm ? "Cancel" : "Close"}
          </button>
          {onConfirm && (
            <button type="button" onClick={onConfirm} className={primaryButton}>
              <Icon size={15} /> {confirmLabel}
            </button>
          )}
        </div>
      </div>
    </div>
    </Overlay>
  );
}
