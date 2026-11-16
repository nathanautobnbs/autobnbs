"use client";

import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { UNREAD_COUNT_LIMIT } from "@/lib/activity/client";
import { useActivity } from "./ActivityContext";
import ActivityItemRow from "./ActivityItemRow";

// The bell in the dashboard header: unread count, and the latest 10.
export default function ActivityBell({ onSeeAll }: { onSeeAll: () => void }) {
  const { latest, unread, open, markAllRead, error } = useActivity();
  const [isOpen, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const badge = unread >= UNREAD_COUNT_LIMIT ? "9+" : String(unread);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [isOpen]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={isOpen}
        aria-haspopup="true"
        aria-label={unread ? `Activity, ${unread >= UNREAD_COUNT_LIMIT ? "more than 9" : unread} unread` : "Activity"}
        className="relative inline-flex items-center justify-center w-11 h-11 rounded-full bg-white border border-gray-200 hover:border-gray-900/30 text-gray-900"
      >
        <Bell size={18} />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-bold leading-5 text-center ring-2 ring-white">
            {badge}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Activity"
          // Phones: across the screen under the header (the bell isn't at
          // the right edge there). Wider screens: under the bell.
          className="fixed inset-x-4 top-36 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 z-40 glass-card rounded-2xl shadow-xl p-2"
        >
          <div className="flex items-center justify-between gap-2 px-3 py-2">
            <h2 className="font-display font-bold text-sm text-gray-900">Activity</h2>
            {unread > 0 && (
              <button type="button" onClick={() => markAllRead()} className="min-h-9 px-2 text-xs font-display font-semibold text-gray-600 hover:text-gray-900 hover:underline">
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-[min(28rem,60vh)] overflow-y-auto">
            {latest === null ? (
              <p className="px-3 py-4 text-sm text-gray-500">Loading…</p>
            ) : latest.length === 0 ? (
              <p className="px-3 py-4 text-sm text-gray-500">{error ?? "Nothing yet. Cleans, guest messages and tool results will show here."}</p>
            ) : (
              <ul>
                {latest.map((item) => (
                  <li key={item.id}>
                    <ActivityItemRow
                      item={item}
                      onOpen={(i) => {
                        setOpen(false);
                        open(i);
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="border-t border-gray-900/10 mt-1 pt-1">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onSeeAll();
              }}
              className="w-full min-h-11 rounded-xl text-sm font-display font-semibold text-gray-900 hover:bg-gold-600"
            >
              See all activity
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
