"use client";

import { useId, useState } from "react";
import { Send, X } from "lucide-react";
import type { Cleaner, ManualJob, SchedulerProperty } from "@/lib/cleaning/types";
import { isISODate, isTime, todayISO } from "@/lib/cleaning/dates";
import DatePicker from "./DatePicker";
import { iconButton, inputClass, labelClass, primaryButton, secondaryButton } from "./ui";

type Draft = { propertyId: string; date: string; time: string; cleanerId: string; note: string };

// Adds a manual job, or edits one when `initial` is given. The main
// button saves and emails the cleaner (after a confirmation the parent
// shows); "Save without sending" just logs the clean.
export default function ManualJobForm({
  initial,
  preset,
  properties,
  cleaners,
  hostReady,
  onSave,
  onSaveAndSend,
  onCancel,
}: {
  initial: ManualJob | null;
  // A new clean's property and date, e.g. from a day on the week board.
  preset?: { propertyId: string; date: string };
  properties: SchedulerProperty[];
  cleaners: Cleaner[];
  hostReady: boolean;
  onSave: (job: ManualJob) => Promise<void>;
  onSaveAndSend: (job: ManualJob) => Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => {
    if (initial) {
      return {
        propertyId: initial.propertyId,
        date: initial.date,
        time: initial.time ?? "",
        cleanerId: initial.cleanerId ?? "",
        note: initial.note,
      };
    }
    const first = properties.find((p) => p.id === preset?.propertyId) ?? properties[0];
    return {
      propertyId: first?.id ?? "",
      date: preset?.date ?? todayISO(),
      time: "",
      cleanerId: first?.defaultCleanerId ?? "",
      note: "",
    };
  });
  const [error, setError] = useState<string | null>(null);
  const dateId = useId();
  const [saving, setSaving] = useState(false);

  // Picking a property resets the cleaner to that property's default.
  const changeProperty = (propertyId: string) => {
    const property = properties.find((p) => p.id === propertyId);
    setDraft({ ...draft, propertyId, cleanerId: property?.defaultCleanerId ?? "" });
  };

  const property = properties.find((p) => p.id === draft.propertyId);
  // Why the job can't be emailed yet, if it can't.
  const sendBlocker = !draft.cleanerId
    ? "Choose a cleaner to send this clean to."
    : !property?.address
      ? "Add this property's street address to send the clean."
      : !hostReady
        ? "Add your name, email and phone under Your details to send the clean."
        : null;

  const submit = async (e: React.FormEvent, mode: "send" | "save") => {
    e.preventDefault();
    if (!properties.some((p) => p.id === draft.propertyId)) return setError("Choose a property.");
    if (!isISODate(draft.date)) return setError("Choose a date for the clean (DD/MM/YYYY).");
    if (draft.time && !isTime(draft.time)) return setError("That time isn't valid.");

    if (mode === "send" && sendBlocker) return setError(sendBlocker);

    setSaving(true);
    setError(null);
    try {
      await (mode === "send" ? onSaveAndSend : onSave)({
        id: initial?.id ?? crypto.randomUUID(),
        propertyId: draft.propertyId,
        date: draft.date,
        time: draft.time || null,
        cleanerId: draft.cleanerId || null,
        note: draft.note.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the clean.");
    }
    // Still mounted if the host cancelled the send confirmation.
    setSaving(false);
  };

  return (
    <form onSubmit={(e) => submit(e, "send")} className="rounded-xl bg-gold-600/40 border border-pink-200 p-4 mb-5 space-y-3">
      <div className="flex items-center justify-between">
        <p className="font-display font-semibold text-sm text-gray-900">
          {initial ? "Edit scheduled clean" : "Schedule a clean"}
        </p>
        <button type="button" onClick={onCancel} className={iconButton} aria-label="Cancel">
          <X size={18} />
        </button>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block">
          <span className={labelClass}>Property</span>
          <select value={draft.propertyId} onChange={(e) => changeProperty(e.target.value)} className={inputClass}>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={labelClass}>Cleaner</span>
          <select
            value={draft.cleanerId}
            onChange={(e) => setDraft({ ...draft, cleanerId: e.target.value })}
            className={inputClass}
          >
            <option value="">Not assigned</option>
            {cleaners.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {/* Not a wrapping <label>: the picker contains its own buttons. */}
        <div>
          <label htmlFor={dateId} className={labelClass}>
            Date
          </label>
          <DatePicker
            id={dateId}
            required
            value={draft.date}
            onChange={(date) => setDraft((d) => ({ ...d, date }))}
          />
        </div>
        <label className="block">
          <span className={labelClass}>
            Time <span className="font-normal text-gray-400">(optional)</span>
          </span>
          <input
            type="time"
            value={draft.time}
            onChange={(e) => setDraft({ ...draft, time: e.target.value })}
            className={inputClass}
          />
        </label>
      </div>

      <label className="block">
        <span className={labelClass}>
          Note <span className="font-normal text-gray-400">(optional)</span>
        </span>
        <input
          value={draft.note}
          onChange={(e) => setDraft({ ...draft, note: e.target.value })}
          placeholder="e.g. Deep clean, including oven and windows"
          maxLength={300}
          className={inputClass}
        />
      </label>

      {error && <p className="text-sm text-red-700">{error}</p>}
      {!error && sendBlocker && <p className="text-xs text-gray-600">{sendBlocker}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={saving || !!sendBlocker} className={primaryButton}>
          <Send size={15} /> Send to cleaner
        </button>
        <button type="button" onClick={(e) => submit(e, "save")} disabled={saving} className={secondaryButton}>
          Save without sending
        </button>
      </div>
    </form>
  );
}
