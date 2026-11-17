"use client";

import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { DEFAULT_PROPERTY_SETTINGS, type SchedulerProperty } from "@/lib/cleaning/types";
import { calendarPlatformOf, validateICalUrl } from "@/lib/cleaning/icalUrl";
import { PROPERTY_TYPES } from "@/lib/listing/propertyTypes";
import { deriveArea } from "@/lib/properties/labels";
import { ICalHelp } from "../cleaning/ICalHelp";
import { iconButton, inputClass, labelClass, primaryButton } from "../cleaning/ui";

type Draft = { name: string; icalUrl: string; address: string; area: string; propertyType: string; notes: string };

const draftOf = (p: SchedulerProperty | null): Draft => ({
  name: p?.name ?? "",
  icalUrl: p?.icalUrl ?? "",
  address: p?.address ?? "",
  area: p?.area ?? "",
  propertyType: p?.propertyType ?? "",
  notes: p?.notes ?? "",
});

// A property's details: adding a new one (property null) or editing one.
// After saving, a new or changed iCal link is synced straight away.
export default function PropertyForm({
  property,
  onSave,
  onSync,
  onCancel,
  onSaved,
  className = "",
}: {
  property: SchedulerProperty | null;
  onSave: (property: SchedulerProperty) => Promise<void>;
  onSync: (property: SchedulerProperty) => void;
  // Shown as a close button when given (adding); editing in place has none.
  onCancel?: () => void;
  onSaved?: (property: SchedulerProperty) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(property));
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const changed = JSON.stringify(draft) !== JSON.stringify(draftOf(property));
  const set = (patch: Partial<Draft>) => {
    setDraft({ ...draft, ...patch });
    setStatus("idle");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = draft.name.trim();
    const icalUrl = draft.icalUrl.trim();
    if (!name) return setError("Add a property name.");
    if (!draft.address.trim()) return setError("Add the property's street address so cleaners can find it.");
    if (icalUrl) {
      const check = validateICalUrl(icalUrl);
      if (!check.ok) return setError(check.error);
    }
    const saved: SchedulerProperty = {
      ...DEFAULT_PROPERTY_SETTINGS,
      ...property,
      id: property?.id ?? crypto.randomUUID(),
      name,
      icalUrl,
      address: draft.address.trim(),
      area: draft.area.trim(),
      propertyType: draft.propertyType.trim(),
      notes: draft.notes.trim(),
      defaultCleanerId: property?.defaultCleanerId ?? null,
      // A new link means the cached bookings are for a different calendar.
      lastSyncedAt: property && property.icalUrl === icalUrl ? property.lastSyncedAt : null,
    };
    setError(null);
    setStatus("saving");
    try {
      await onSave(saved);
      setStatus("saved");
      if (icalUrl && icalUrl !== property?.icalUrl) onSync(saved);
      onSaved?.(saved);
    } catch (err) {
      setStatus("idle");
      setError(err instanceof Error ? err.message : "Couldn't save the property.");
    }
  };

  const id = property?.id ?? "new";
  return (
    <form onSubmit={submit} className={`space-y-4 ${className}`}>
      <div className="grid sm:grid-cols-2 gap-4">
        <label className="block">
          <span className={labelClass}>Property name</span>
          <input
            autoFocus={!property}
            value={draft.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="e.g. Harbour View Loft"
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className={labelClass}>
            Property type <span className="font-normal text-gray-400">(optional)</span>
          </span>
          <input
            value={draft.propertyType}
            onChange={(e) => set({ propertyType: e.target.value })}
            list={`property-types-${id}`}
            placeholder="e.g. Apartment"
            maxLength={100}
            className={inputClass}
          />
          <datalist id={`property-types-${id}`}>
            {PROPERTY_TYPES.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </label>
        <label className="block">
          <span className={labelClass}>Street address</span>
          <input
            value={draft.address}
            onChange={(e) => set({ address: e.target.value })}
            placeholder="e.g. 12 Harbour Road, Lyttelton 8082"
            maxLength={200}
            autoComplete="street-address"
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className={labelClass}>
            Suburb or town <span className="font-normal text-gray-400">(optional)</span>
          </span>
          <input
            value={draft.area}
            onChange={(e) => set({ area: e.target.value })}
            placeholder={deriveArea(draft.address) || "e.g. Frankton"}
            maxLength={100}
            className={inputClass}
          />
          <span className="block text-xs text-gray-500 mt-1">Shown under the name and in the property switcher.</span>
        </label>
      </div>
      <div>
        <label className="block">
          <span className={labelClass}>Airbnb iCal link</span>
          <input
            value={draft.icalUrl}
            onChange={(e) => set({ icalUrl: e.target.value })}
            placeholder="https://www.airbnb.co.nz/calendar/ical/….ics?s=…"
            className={inputClass}
          />
        </label>
        <p className="text-xs text-gray-500 mt-1">
          Airbnb can take a few hours to update this calendar, so very recent changes may appear later.
        </p>
        {calendarPlatformOf(draft.icalUrl) === "vrbo" && (
          <p className="text-xs text-gray-600 mt-1">
            <span className="font-semibold">Other calendars (beta):</span> VRBO calendars work, but Airbnb is the one we
            fully support. Check your first few cleans come out right.
          </p>
        )}
        {property?.icalUrl && (
          draft.icalUrl.trim() ? (
            <button
              type="button"
              onClick={() => set({ icalUrl: "" })}
              className="mt-1 text-xs font-semibold text-red-700 underline-offset-2 hover:underline min-h-9"
            >
              Remove calendar link
            </button>
          ) : (
            <p className="text-xs text-amber-800 mt-1">
              When you save, syncing stops. Cleans already scheduled stay as they are, and you can add a link again any time.
            </p>
          )
        )}
        <ICalHelp compact />
      </div>
      <label className="block">
        <span className={labelClass}>
          Notes for cleaner <span className="font-normal text-gray-400">(optional)</span>
        </span>
        <textarea
          value={draft.notes}
          onChange={(e) => set({ notes: e.target.value })}
          placeholder="e.g. Lockbox code 4821 by the side gate. Spare linen and supplies in the hallway cupboard."
          rows={3}
          maxLength={1000}
          className={`${inputClass} resize-y`}
        />
        <span className="block text-xs text-gray-500 mt-1">Included in every job email sent to the cleaner.</span>
      </label>
      {error && (
        <p className="text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={(!!property && !changed) || status === "saving"} className={primaryButton}>
          {status === "saving" && <Loader2 size={15} className="animate-spin" />}
          {property ? "Save changes" : "Add property"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className={iconButton} aria-label="Cancel">
            <X size={18} />
          </button>
        )}
        {property && status === "saved" && !changed && <span className="text-sm text-emerald-700">Saved</span>}
      </div>
    </form>
  );
}
