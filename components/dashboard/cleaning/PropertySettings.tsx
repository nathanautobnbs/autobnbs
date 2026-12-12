"use client";

import { useState } from "react";
import { Loader2, Settings2 } from "lucide-react";
import type { Cleaner, SchedulerProperty } from "@/lib/cleaning/types";
import { formatDateTime, formatTime, isTime } from "@/lib/cleaning/dates";
import { smallButton } from "./ui";

// A property's cleaning settings (times, duration, backup cleaner, Manual or
// Automatic, the confirm window), shared by the Cleaning Scheduler and the
// property's page.

export type SyncState = { status: "idle" | "syncing" | "error"; error?: string };

export function syncedAgo(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `on ${formatDateTime(iso)}`;
}

// ---------- Cleaning settings per property ----------

const selectClass =
  "w-full rounded-lg border border-pink-200 px-2.5 py-1.5 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-gray-900/20";

const DURATIONS = [60, 90, 120, 150, 180, 210, 240, 300, 360, 480];
const CONFIRM_WINDOWS = [2, 4, 6, 12, 24, 48];

export const formatDuration = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h && m ? `${h} h ${m} min` : h ? `${h} hour${h === 1 ? "" : "s"}` : `${m} min`;
};

const SETTINGS_KEYS = ["checkoutTime", "checkinTime", "cleanDurationMinutes", "backupCleanerId", "bookingMode", "confirmWithinHours"] as const;
type Settings = Pick<SchedulerProperty, (typeof SETTINGS_KEYS)[number]>;

export function CleaningSettings({
  property,
  cleaners,
  onSave,
  defaultOpen = false,
}: {
  property: SchedulerProperty;
  cleaners: Cleaner[];
  onSave: (property: SchedulerProperty) => Promise<void>;
  defaultOpen?: boolean;
}) {
  const pick = (p: SchedulerProperty): Settings =>
    Object.fromEntries(SETTINGS_KEYS.map((k) => [k, p[k]])) as Settings;
  const [draft, setDraft] = useState<Settings>(() => pick(property));
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const changed = JSON.stringify(draft) !== JSON.stringify(pick(property));
  const set = (patch: Partial<Settings>) => {
    setDraft({ ...draft, ...patch });
    setStatus("idle");
  };

  const save = async () => {
    if (!isTime(draft.checkoutTime) || !isTime(draft.checkinTime)) return setError("Pick valid checkout and check-in times.");
    if (draft.backupCleanerId && draft.backupCleanerId === property.defaultCleanerId) {
      return setError("The backup cleaner should be someone other than the default cleaner.");
    }
    setError(null);
    setStatus("saving");
    try {
      await onSave({ ...property, ...draft });
      setStatus("saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the settings.");
      setStatus("error");
    }
  };

  return (
    <details open={defaultOpen} className="group mt-3 rounded-xl border border-pink-200 bg-white/60">
      <summary className="flex items-center gap-2 px-3 py-2 cursor-pointer list-none text-xs font-semibold text-gray-700 [&::-webkit-details-marker]:hidden">
        <Settings2 size={13} className="shrink-0" />
        Cleaning settings
        <span className="font-normal text-gray-500 truncate">
          {formatTime(property.checkoutTime)} start, {formatDuration(property.cleanDurationMinutes)},{" "}
          {property.bookingMode === "automatic" ? "sent automatically" : "you send each one"}
        </span>
      </summary>
      <div className="px-3 pb-3 pt-1 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <label className="block">
          <span className="block text-gray-600 mb-1">Standard checkout time (clean starts)</span>
          <input type="time" value={draft.checkoutTime} onChange={(e) => set({ checkoutTime: e.target.value })} className={selectClass} />
        </label>
        <label className="block">
          <span className="block text-gray-600 mb-1">Standard check-in time (must be done by)</span>
          <input type="time" value={draft.checkinTime} onChange={(e) => set({ checkinTime: e.target.value })} className={selectClass} />
        </label>
        <label className="block">
          <span className="block text-gray-600 mb-1">How long a clean takes</span>
          <select
            value={draft.cleanDurationMinutes}
            onChange={(e) => set({ cleanDurationMinutes: Number(e.target.value) })}
            className={selectClass}
          >
            {Array.from(new Set([...DURATIONS, draft.cleanDurationMinutes]))
              .sort((a, b) => a - b)
              .map((m) => (
                <option key={m} value={m}>
                  {formatDuration(m)}
                </option>
              ))}
          </select>
        </label>
        <label className="block">
          <span className="block text-gray-600 mb-1">Backup cleaner (optional)</span>
          <select
            value={draft.backupCleanerId ?? ""}
            onChange={(e) => set({ backupCleanerId: e.target.value || null })}
            className={selectClass}
          >
            <option value="">None</option>
            {cleaners
              .filter((c) => c.id !== property.defaultCleanerId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>
        <fieldset className="sm:col-span-2">
          <legend className="text-gray-600 mb-1">New cleans from Airbnb bookings</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(
              [
                ["manual", "Manual", "I review each clean and send it to the cleaner."],
                ["automatic", "Automatic", "Each new clean is emailed to the default cleaner straight away."],
              ] as const
            ).map(([mode, label, help]) => (
              <label
                key={mode}
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 cursor-pointer ${
                  draft.bookingMode === mode ? "border-gray-900 bg-gold-600/40" : "border-pink-200 bg-white"
                }`}
              >
                <input
                  type="radio"
                  name={`mode-${property.id}`}
                  checked={draft.bookingMode === mode}
                  onChange={() => set({ bookingMode: mode })}
                  className="mt-0.5"
                />
                <span>
                  <span className="block font-semibold text-gray-900">{label}</span>
                  <span className="block text-gray-500">{help}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="block sm:col-span-2">
          <span className="block text-gray-600 mb-1">Remind the cleaner if they haven&apos;t confirmed within</span>
          <select
            value={draft.confirmWithinHours}
            onChange={(e) => set({ confirmWithinHours: Number(e.target.value) })}
            className={selectClass}
          >
            {Array.from(new Set([...CONFIRM_WINDOWS, draft.confirmWithinHours]))
              .sort((a, b) => a - b)
              .map((h) => (
                <option key={h} value={h}>
                  {h} hours
                </option>
              ))}
          </select>
          <span className="block text-gray-500 mt-1">
            Always at least 24 hours before the clean. If they still don&apos;t answer, we let you know.
          </span>
        </label>
        {error && <p className="sm:col-span-2 text-red-700">{error}</p>}
        <div className="sm:col-span-2 flex items-center gap-3">
          <button
            type="button"
            onClick={save}
            disabled={!changed || status === "saving"}
            className={`${smallButton} bg-gray-900 text-white hover:bg-gray-800`}
          >
            {status === "saving" ? <Loader2 size={13} className="animate-spin" /> : null} Save settings
          </button>
          {status === "saved" && !changed && <span className="text-emerald-700">Saved</span>}
        </div>
      </div>
    </details>
  );
}
