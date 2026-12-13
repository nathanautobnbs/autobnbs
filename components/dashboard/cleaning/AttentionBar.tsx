"use client";

import { useState } from "react";
import { AlertTriangle, BellRing, ChevronDown, Info, X } from "lucide-react";

export type AttentionItem = {
  key: string;
  tone: "danger" | "warning" | "info";
  message: string;
  action?: { label: string; run: () => void };
  // More choices after the main one, in plain outline buttons.
  more?: { label: string; run: () => void }[];
  onDismiss?: () => void;
};

const TONES = {
  danger: { box: "bg-red-50 border-red-200 text-red-900", button: "bg-red-600 text-white hover:bg-red-700", Icon: AlertTriangle },
  warning: { box: "bg-amber-50 border-amber-200 text-amber-900", button: "bg-gray-900 text-white hover:bg-gray-800", Icon: BellRing },
  info: { box: "bg-sky-50 border-sky-200 text-sky-950", button: "bg-gray-900 text-white hover:bg-gray-800", Icon: Info },
} as const;

// Everything about the cleans that needs the host, most urgent first: the
// top one as a slim bar with its action, "and N more" for the rest.
// Nothing shows when there's nothing to do.
export default function AttentionBar({ items }: { items: AttentionItem[] }) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  const shown = open ? items : items.slice(0, 1);

  return (
    <section aria-label="Needs your attention" className="space-y-1.5">
      {shown.map((item, i) => {
        const tone = TONES[item.tone];
        return (
          <div
            key={item.key}
            role={item.tone === "danger" ? "alert" : "status"}
            className={`rounded-xl border px-4 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm ${tone.box}`}
          >
            <tone.Icon size={16} className="shrink-0" />
            <p className="flex-1 min-w-[12rem]">{item.message}</p>
            {i === 0 && items.length > 1 && (
              <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                aria-expanded={open}
                className="inline-flex items-center gap-1 text-xs font-semibold underline-offset-2 hover:underline min-h-9"
              >
                {open ? "Show less" : `and ${items.length - 1} more`}
                <ChevronDown size={14} className={open ? "rotate-180" : ""} />
              </button>
            )}
            {item.action && (
              <button
                type="button"
                onClick={item.action.run}
                className={`shrink-0 font-display font-semibold text-xs px-3.5 min-h-9 rounded-full ${tone.button}`}
              >
                {item.action.label}
              </button>
            )}
            {item.more?.map((m) => (
              <button
                key={m.label}
                type="button"
                onClick={m.run}
                className="shrink-0 font-display font-semibold text-xs px-3.5 min-h-9 rounded-full bg-white border border-gray-300 text-gray-900 hover:bg-gray-50"
              >
                {m.label}
              </button>
            ))}
            {item.onDismiss && (
              <button type="button" onClick={item.onDismiss} className="-m-2 p-2 shrink-0 opacity-70 hover:opacity-100" aria-label="Dismiss">
                <X size={16} />
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}
