"use client";

import { useState } from "react";
import {
  AlertCircle,
  ArrowUpCircle,
  CalendarDays,
  CheckCircle2,
  House,
  LayoutDashboard,
  Link2,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Settings2,
  RefreshCw,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { DEFAULT_PROPERTY_SETTINGS, type Booking, type Cleaner, type SchedulerProperty } from "@/lib/cleaning/types";
import { validateICalUrl } from "@/lib/cleaning/icalUrl";
import { nextCheckIn } from "@/lib/cleaning/properties";
import { HOST_TOOLS_PLAN, formatPrice, gstLabel } from "@/lib/billing/plans";
import { formatDate, formatDateTime, formatTime, isTime, todayISO } from "@/lib/cleaning/dates";
import { PROPERTY_TYPES } from "@/lib/listing/propertyTypes";
import { deriveArea, propertyLabel } from "@/lib/properties/labels";
import CoverPhoto from "../properties/CoverPhoto";
import { iconButton, inputClass, labelClass, primaryButton, secondaryButton, sectionHeading, smallButton } from "./ui";

export type SyncState = { status: "idle" | "syncing" | "error"; error?: string };

type Draft = { id: string | null; name: string; icalUrl: string; address: string; area: string; propertyType: string; notes: string };

function syncedAgo(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `on ${formatDateTime(iso)}`;
}

export default function PropertySettings({
  properties,
  cleaners,
  bookings,
  sync,
  onSave,
  onDelete,
  onSync,
  propertyLimit,
  onUpgrade,
  onOpen,
}: {
  properties: SchedulerProperty[];
  cleaners: Cleaner[];
  // Synced bookings by property id, for each property's next check-in.
  bookings: Record<string, Booking[]>;
  sync: Record<string, SyncState>;
  onSave: (property: SchedulerProperty) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onSync: (property: SchedulerProperty) => void;
  // How many properties the plan covers. The database enforces it too.
  propertyLimit: number;
  onUpgrade: () => void;
  // Opens the property's profile page, when shown.
  onOpen?: (id: string) => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const atLimit = properties.length >= propertyLimit;
  const today = todayISO();

  const startEdit = (p: SchedulerProperty | null) => {
    setDraft(
      p
        ? { id: p.id, name: p.name, icalUrl: p.icalUrl, address: p.address, area: p.area, propertyType: p.propertyType, notes: p.notes }
        : { id: null, name: "", icalUrl: "", address: "", area: "", propertyType: "", notes: "" }
    );
    setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const name = draft.name.trim();
    const icalUrl = draft.icalUrl.trim();
    if (!name) return setError("Add a property name.");
    if (!draft.address.trim()) return setError("Add the property's street address so cleaners can find it.");
    if (icalUrl) {
      const check = validateICalUrl(icalUrl);
      if (!check.ok) return setError(check.error);
    }
    const existing = properties.find((p) => p.id === draft.id);
    const property: SchedulerProperty = {
      ...DEFAULT_PROPERTY_SETTINGS,
      ...existing,
      id: existing?.id ?? crypto.randomUUID(),
      name,
      icalUrl,
      address: draft.address.trim(),
      area: draft.area.trim(),
      propertyType: draft.propertyType.trim(),
      notes: draft.notes.trim(),
      defaultCleanerId: existing?.defaultCleanerId ?? null,
      // A new link means the cached bookings are for a different calendar.
      lastSyncedAt: existing && existing.icalUrl === icalUrl ? existing.lastSyncedAt : null,
    };
    try {
      await onSave(property);
      setDraft(null);
      if (icalUrl && icalUrl !== existing?.icalUrl) onSync(property);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the property.");
    }
  };

  return (
    <div className="glass-card rounded-2xl p-6">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className={sectionHeading}>
          Properties{" "}
          <span className="font-sans font-normal text-sm text-gray-500">
            {properties.length} of {propertyLimit} on your plan
          </span>
        </h3>
        {!draft && !atLimit && (
          <button onClick={() => startEdit(null)} className={secondaryButton}>
            <Plus size={15} /> Add property
          </button>
        )}
      </div>

      {atLimit && !draft?.id && (
        <div className="rounded-xl bg-gold-600/40 border border-pink-200 p-4 mb-4 flex flex-wrap items-center gap-3 text-sm">
          <p className="flex-1 min-w-[12rem] text-gray-700">
            Your plan covers {propertyLimit} {propertyLimit === 1 ? "property" : "properties"}. To add another,
            add a property to your plan ({formatPrice(HOST_TOOLS_PLAN.additionalPropertyPrice)} a month {gstLabel()}).
          </p>
          <button onClick={onUpgrade} className={primaryButton}>
            <ArrowUpCircle size={15} /> Upgrade plan
          </button>
        </div>
      )}

      {draft && (
        <form onSubmit={submit} className="rounded-xl bg-gold-600/40 border border-pink-200 p-4 mb-4 space-y-3">
          <label className="block">
            <span className={labelClass}>Property name</span>
            <input autoFocus value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Harbour View Loft" className={inputClass} />
          </label>
          <label className="block">
            <span className={labelClass}>Airbnb iCal link</span>
            <input
              value={draft.icalUrl}
              onChange={(e) => setDraft({ ...draft, icalUrl: e.target.value })}
              placeholder="https://www.airbnb.co.nz/calendar/ical/….ics?s=…"
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className={labelClass}>Street address</span>
            <input
              value={draft.address}
              onChange={(e) => setDraft({ ...draft, address: e.target.value })}
              placeholder="e.g. 12 Harbour Road, Lyttelton 8082"
              maxLength={200}
              autoComplete="street-address"
              className={inputClass}
            />
          </label>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block">
              <span className={labelClass}>
                Suburb or town <span className="font-normal text-gray-400">(optional)</span>
              </span>
              <input
                value={draft.area}
                onChange={(e) => setDraft({ ...draft, area: e.target.value })}
                placeholder={deriveArea(draft.address) || "e.g. Frankton"}
                maxLength={100}
                className={inputClass}
              />
              <span className="block text-xs text-gray-500 mt-1">Shown after the name in the property switcher.</span>
            </label>
            <label className="block">
              <span className={labelClass}>
                Property type <span className="font-normal text-gray-400">(optional)</span>
              </span>
              <input
                value={draft.propertyType}
                onChange={(e) => setDraft({ ...draft, propertyType: e.target.value })}
                list="property-types"
                placeholder="e.g. Apartment"
                maxLength={100}
                className={inputClass}
              />
              <datalist id="property-types">
                {PROPERTY_TYPES.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </label>
          </div>
          <label className="block">
            <span className={labelClass}>
              Notes for cleaner <span className="font-normal text-gray-400">(optional)</span>
            </span>
            <textarea
              value={draft.notes}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              placeholder="e.g. Lockbox code 4821 by the side gate. Spare linen and supplies in the hallway cupboard."
              rows={3}
              maxLength={1000}
              className={`${inputClass} resize-y`}
            />
            <span className="block text-xs text-gray-500 mt-1">Included in every job email sent to the cleaner.</span>
          </label>
          {error &&<p className="text-sm text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" className={primaryButton}>
              {draft.id ? "Save changes" : "Add property"}
            </button>
            <button type="button" onClick={() => setDraft(null)} className={iconButton} aria-label="Cancel">
              <X size={18} />
            </button>
          </div>
        </form>
      )}

      {properties.length === 0 && !draft ? (
        <div className="text-center py-8 text-gray-500 text-sm">
          <House size={24} className="mx-auto mb-2 text-gray-400" />
          No properties yet. Add one with its Airbnb iCal link to start scheduling.
        </div>
      ) : (
        <ul className="divide-y divide-pink-100">
          {properties.map((p) => {
            const state = sync[p.id];
            const syncing = state?.status === "syncing";
            return (
              <li key={p.id} className="py-4">
                <div className="flex items-start justify-between gap-3">
                  {/* The Properties page (not the Cleaning Scheduler's copy) shows each cover. */}
                  {onOpen && (
                    <button type="button" onClick={() => onOpen(p.id)} className="shrink-0 rounded-xl overflow-hidden" aria-label={`Open ${p.name}`}>
                      <CoverPhoto propertyId={p.id} name={p.name} className="w-20 h-16 sm:w-28 sm:h-20 rounded-xl" />
                    </button>
                  )}
                  <div className="min-w-0 flex-1">
                    {onOpen ? (
                      <button
                        type="button"
                        onClick={() => onOpen(p.id)}
                        className="font-semibold text-gray-900 text-sm text-left underline-offset-2 hover:underline"
                      >
                        {propertyLabel(p)}
                      </button>
                    ) : (
                      <p className="font-semibold text-gray-900 text-sm">{propertyLabel(p)}</p>
                    )}
                    {p.address ? (
                      <p className="flex items-center gap-1.5 text-xs text-gray-500 mt-0.5">
                        <MapPin size={12} className="shrink-0" />
                        <span className="truncate">{p.address}</span>
                      </p>
                    ) : (
                      // Properties saved before the address was required.
                      <p className="flex items-center gap-1.5 text-xs text-red-700 mt-0.5">
                        <MapPin size={12} className="shrink-0" /> No address yet. Edit to add one.
                      </p>
                    )}
                    {p.notes && (
                      <p className="flex items-center gap-1.5 text-xs text-gray-500 mt-0.5">
                        <StickyNote size={12} className="shrink-0" /> Has notes for cleaner
                      </p>
                    )}
                    <p className="flex items-center gap-1.5 text-xs text-gray-500 mt-0.5 truncate">
                      <Link2 size={12} className="shrink-0" />
                      {p.icalUrl ? <span className="truncate">{p.icalUrl}</span> : "No iCal link yet"}
                    </p>
                    {p.icalUrl && (
                      <p className="flex items-center gap-1.5 text-xs text-gray-500 mt-0.5">
                        <CalendarDays size={12} className="shrink-0" />
                        {(() => {
                          const next = nextCheckIn(bookings[p.id], today);
                          return next ? `Next check-in ${formatDate(next)}` : "No upcoming check-ins";
                        })()}
                      </p>
                    )}
                  </div>
                  {confirmDelete === p.id ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => onDelete(p.id).finally(() => setConfirmDelete(null))}
                        className={`${smallButton} bg-red-600 text-white hover:bg-red-700`}
                      >
                        Delete
                      </button>
                      <button onClick={() => setConfirmDelete(null)} className={`${smallButton} text-gray-600 hover:bg-gold-600`}>
                        Keep
                      </button>
                    </div>
                  ) : (
                    <div className="flex shrink-0">
                      <button onClick={() => startEdit(p)} className={iconButton} aria-label={`Edit ${p.name}`}>
                        <Pencil size={15} />
                      </button>
                      <button onClick={() => setConfirmDelete(p.id)} className={iconButton} aria-label={`Delete ${p.name}`}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  )}
                </div>

                {onOpen && (
                  <button
                    type="button"
                    onClick={() => onOpen(p.id)}
                    className={`${smallButton} mt-2 bg-gray-900/8 border border-gray-900/15 text-gray-900 hover:bg-gray-900/15`}
                  >
                    <LayoutDashboard size={13} /> Open property profile
                  </button>
                )}

                <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-2">
                  <label className="flex items-center gap-2 text-xs text-gray-600 sm:flex-1">
                    <span className="shrink-0">Default cleaner</span>
                    <select
                      value={p.defaultCleanerId ?? ""}
                      onChange={(e) => onSave({ ...p, defaultCleanerId: e.target.value || null })}
                      className="flex-1 min-w-0 rounded-lg border border-pink-200 px-2.5 py-1.5 text-xs text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-gray-900/20"
                    >
                      <option value="">Not assigned</option>
                      {cleaners.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    onClick={() => onSync(p)}
                    disabled={!p.icalUrl || syncing}
                    className={`${smallButton} bg-gray-900 text-white hover:bg-gray-800 self-start sm:self-auto`}
                  >
                    {syncing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                    {syncing ? "Syncing…" : "Sync now"}
                  </button>
                </div>

                <CleaningSettings property={p} cleaners={cleaners} onSave={onSave} />

                {state?.status === "error" || (p.lastSyncError && !syncing && state?.status !== "idle") ? (
                  <p className="mt-2 flex items-start gap-1.5 text-xs text-red-700">
                    <AlertCircle size={13} className="shrink-0 mt-px" /> {state?.error ?? p.lastSyncError}
                  </p>
                ) : p.lastSyncedAt && !syncing ? (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-500">
                    <CheckCircle2 size={13} className="shrink-0" /> Synced {syncedAgo(p.lastSyncedAt)}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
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

function CleaningSettings({
  property,
  cleaners,
  onSave,
}: {
  property: SchedulerProperty;
  cleaners: Cleaner[];
  onSave: (property: SchedulerProperty) => Promise<void>;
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
    <details className="group mt-3 rounded-xl border border-pink-200 bg-white/60">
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
