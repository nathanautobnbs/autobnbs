"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  Flame,
  List,
  Loader2,
  MapPin,
  PartyPopper,
  Ruler,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cleaningRepository } from "@/lib/cleaning/repository";
import { daysBetween, formatDate } from "@/lib/cleaning/dates";
import type { ISODate, SchedulerProperty } from "@/lib/cleaning/types";
import { ATTRIBUTION, SUGGESTED_PLACES, searchEvents } from "@/lib/events/source";
import { busiestDates, demandByDate, demandLevel } from "@/lib/events/demand";
import { distanceKm } from "@/lib/events/geo";
import {
  CATEGORY_LABELS,
  SIZE_LABELS,
  type EventCategory,
  type EventSearchResult,
  type EventSize,
  type LocalEvent,
} from "@/lib/events/types";
import { inputClass, labelClass, sectionHeading, smallButton } from "../cleaning/ui";
import EventCalendar, { HighDemandTag, LEVEL_CLASSES } from "./EventCalendar";

const RADII = [10, 25, 50] as const;
const RANGES = [30, 60, 90] as const;
const CATEGORIES = Object.keys(CATEGORY_LABELS) as EventCategory[];
const SIZES = Object.keys(SIZE_LABELS) as EventSize[];
const BUSY_DATES_SHOWN = 5;
const DEFAULT_LOCATION = "Wellington Central";

type Results =
  | { status: "loading" }
  | { status: "unplaced"; text: string }
  | { status: "error"; error: string }
  | ({ status: "done" } & EventSearchResult);

// "Sat 17 Oct" for the first day of a range, "Sat 17 Oct 2026" otherwise.
const shortDate = (iso: ISODate) => formatDate(iso).replace(/ \d{4}$/, "");
const dateRange = (start: ISODate, end: ISODate) =>
  start === end ? formatDate(start) : `${shortDate(start)} – ${formatDate(end)}`;

// "Tue 10 Nov 2026", "Sat 14 – Sun 15 Nov 2026", "Tue 10 Nov 2026 + 3 more dates".
function whenText(e: LocalEvent): string {
  if (e.days.length === 0) return `Ongoing, ${dateRange(e.start, e.end)}`;
  if (e.days.length === daysBetween(e.start, e.end) + 1) return dateRange(e.start, e.end);
  const more = e.days.length - 1;
  return `${formatDate(e.days[0])} + ${more} more ${more === 1 ? "date" : "dates"}`;
}

const venueLine = (e: LocalEvent) => [e.venue, e.town].filter(Boolean).join(", ");

const formatDistance = (km: number) => (km < 1 ? "under 1 km" : `${km < 10 ? km.toFixed(1) : Math.round(km)} km`);

export default function EventFinder() {
  const [properties, setProperties] = useState<SchedulerProperty[] | null>(null);
  const [mode, setMode] = useState<"property" | "typed">("property");
  const [propertyId, setPropertyId] = useState("");
  const [typed, setTyped] = useState(DEFAULT_LOCATION);
  const [debouncedTyped, setDebouncedTyped] = useState(DEFAULT_LOCATION);
  const [radius, setRadius] = useState<(typeof RADII)[number]>(25);
  const [range, setRange] = useState<(typeof RANGES)[number]>(60);
  const [categories, setCategories] = useState<Set<EventCategory>>(new Set());
  const [sizes, setSizes] = useState<Set<EventSize>>(new Set());
  const [view, setView] = useState<"list" | "calendar">("list");
  const [results, setResults] = useState<Results>({ status: "loading" });
  const requestId = useRef(0);

  // The Cleaning Scheduler's properties; with none, start on a typed location.
  useEffect(() => {
    cleaningRepository
      .load()
      .then(({ properties }) => {
        setProperties(properties);
        if (properties.length > 0) setPropertyId(properties[0].id);
        else setMode("typed");
      })
      .catch(() => {
        setProperties([]);
        setMode("typed");
      });
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedTyped(typed), 350);
    return () => clearTimeout(t);
  }, [typed]);

  const property = properties?.find((p) => p.id === propertyId);
  const locationText = mode === "property" ? (property ? property.address || property.name : null) : debouncedTyped;

  useEffect(() => {
    if (properties === null || locationText === null) return;
    if (!locationText.trim()) return setResults({ status: "unplaced", text: "" });
    const id = ++requestId.current;
    const controller = new AbortController();
    setResults({ status: "loading" });
    (async () => {
      try {
        const result = await searchEvents({ location: locationText, radiusKm: radius, days: range, signal: controller.signal });
        if (id !== requestId.current) return;
        setResults(result ? { status: "done", ...result } : { status: "unplaced", text: locationText });
      } catch (err) {
        if (id !== requestId.current || controller.signal.aborted) return;
        setResults({ status: "error", error: err instanceof Error ? err.message : "Couldn't load events." });
      }
    })();
    return () => controller.abort();
  }, [properties, locationText, radius, range]);

  const done = results.status === "done" ? results : null;
  const filtered = useMemo(
    () =>
      (done?.events ?? []).filter(
        (e) => (categories.size === 0 || categories.has(e.category)) && (sizes.size === 0 || sizes.has(e.size))
      ),
    [done, categories, sizes]
  );
  // Busy dates use every event in range (demand doesn't care about the
  // filters); the list and calendar follow the filters.
  const busy = useMemo(
    () => (done ? busiestDates(demandByDate(done.events, done.from, done.to), BUSY_DATES_SHOWN) : []),
    [done]
  );
  const filteredDays = useMemo(() => (done ? demandByDate(filtered, done.from, done.to) : {}), [done, filtered]);

  const toggle = <T,>(set: React.Dispatch<React.SetStateAction<Set<T>>>, value: T) =>
    set((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });

  const hasProperties = (properties?.length ?? 0) > 0;

  return (
    <div className="space-y-5">
      {/* Search */}
      <div className="glass-card rounded-2xl p-6">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto_auto] gap-4 lg:items-end">
          <div className="text-sm min-w-0">
            <div className="flex items-center justify-between gap-3 mb-1.5">
              <span className="text-gray-600 font-medium text-sm">Near</span>
              {hasProperties && (
                <Segmented
                  options={[
                    ["property", "My property"],
                    ["typed", "Type a location"],
                  ]}
                  value={mode}
                  onChange={setMode}
                />
              )}
            </div>
            {mode === "property" && hasProperties ? (
              <select value={propertyId} onChange={(e) => setPropertyId(e.target.value)} className={inputClass}>
                {properties!.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.address ? ` · ${p.address}` : ""}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <input
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  list="event-finder-places"
                  placeholder="Address, suburb or town, e.g. Paraparaumu"
                  className={inputClass}
                />
                <datalist id="event-finder-places">
                  {SUGGESTED_PLACES.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </>
            )}
          </div>
          <div className="text-sm">
            <span className={labelClass}>Radius</span>
            <Segmented options={RADII.map((r) => [r, `${r} km`] as const)} value={radius} onChange={setRadius} />
          </div>
          <div className="text-sm">
            <span className={labelClass}>Dates</span>
            <Segmented options={RANGES.map((r) => [r, `Next ${r} days`] as const)} value={range} onChange={setRange} />
          </div>
        </div>
        {properties !== null && !hasProperties && (
          <p className="text-xs text-gray-500 mt-3">
            Add a property under Properties to search around it in one click.
          </p>
        )}
      </div>

      {results.status === "loading" ? (
        <div className="glass-card rounded-2xl p-10 flex items-center justify-center gap-2 text-sm text-gray-500">
          <Loader2 size={18} className="animate-spin shrink-0" />
          <span>Finding events… The first search for an area can take up to 15 seconds.</span>
        </div>
      ) : results.status === "unplaced" ? (
        <div className="glass-card rounded-2xl p-6 flex items-start gap-3 text-sm text-gray-700">
          <AlertCircle size={18} className="shrink-0 mt-0.5 text-red-600" />
          <div>
            <p>
              Couldn&apos;t find <strong>{results.text || "that location"}</strong>. Try a street address, suburb or
              town in New Zealand, like Te Aro, Petone or Paraparaumu Beach.
            </p>
            {mode === "property" && (
              <button onClick={() => setMode("typed")} className={`${smallButton} mt-3 bg-gray-900 text-white hover:bg-gray-800`}>
                Type a location instead
              </button>
            )}
          </div>
        </div>
      ) : results.status === "error" ? (
        <div className="glass-card rounded-2xl p-6 flex items-start gap-3 text-sm text-red-700">
          <AlertCircle size={18} className="shrink-0 mt-0.5" /> {results.error}
        </div>
      ) : (
        <>
          <BusyDatesCard busy={busy} />

          <div className="glass-card rounded-2xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h3 className={sectionHeading}>Events</h3>
                <p className="text-gray-500 text-sm mt-0.5">
                  {filtered.length} of {results.events.length} within {radius} km of {results.place.name}
                </p>
                {results.capped && (
                  <p className="text-gray-400 text-xs mt-0.5">
                    A busy area: these are the most popular events on Eventfinda. Try a smaller radius or a shorter
                    range to see more.
                  </p>
                )}
              </div>
              <Segmented
                options={[
                  ["list", "List", List],
                  ["calendar", "Calendar", CalendarDays],
                ]}
                value={view}
                onChange={setView}
              />
            </div>

            <div className="space-y-2.5 mb-5">
              <FilterChips
                label="Category"
                values={CATEGORIES}
                labelFor={(c) => CATEGORY_LABELS[c]}
                selected={categories}
                onToggle={(c) => toggle(setCategories, c)}
                onClear={() => setCategories(new Set())}
              />
              <FilterChips
                label="Est. size"
                values={SIZES}
                labelFor={(s) => SIZE_LABELS[s].label}
                selected={sizes}
                onToggle={(s) => toggle(setSizes, s)}
                onClear={() => setSizes(new Set())}
              />
            </div>

            {view === "calendar" ? (
              <EventCalendar key={`${results.from}:${results.to}`} days={filteredDays} from={results.from} to={results.to} />
            ) : filtered.length === 0 ? (
              <div className="text-center py-10 text-gray-500 text-sm">
                <PartyPopper size={24} className="mx-auto mb-2 text-gray-400" />
                {results.events.length === 0
                  ? "No events found. Try a bigger radius or a longer date range."
                  : "No events match these filters."}
              </div>
            ) : (
              <ul className="space-y-3">
                {filtered.map((e) => (
                  <EventRow key={e.id} event={e} km={distanceKm(results.place, e)} />
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      <p className="text-xs text-gray-400 text-center">
        <a href={ATTRIBUTION.eventfinda.url} target="_blank" rel="noopener" className="underline hover:text-gray-600">
          {ATTRIBUTION.eventfinda.label}
        </a>
        {" · "}
        <a href={ATTRIBUTION.osm.url} target="_blank" rel="noopener" className="underline hover:text-gray-600">
          {ATTRIBUTION.osm.label}
        </a>
        {" · "}Event sizes are estimates
      </p>
    </div>
  );
}

function BusyDatesCard({ busy }: { busy: ReturnType<typeof busiestDates> }) {
  return (
    <div className="glass-card rounded-2xl p-6">
      <div className="flex items-start gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-gold-600 flex items-center justify-center shrink-0">
          <TrendingUp size={20} className="text-gray-900" />
        </div>
        <div>
          <h3 className={sectionHeading}>Busy dates</h3>
          <p className="text-gray-500 text-sm mt-0.5">
            {busy.length > 0
              ? "Consider raising your price for these dates, and check your minimum stay."
              : "No events in this range, so no standout dates yet."}
          </p>
        </div>
      </div>
      {busy.length > 0 && (
        <ol className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
          {busy.map((day, i) => (
            <li key={day.date} className="rounded-xl border border-pink-200 bg-white p-3.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-display font-semibold text-gray-400">#{i + 1}</span>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-display font-semibold px-2 py-0.5 rounded-full border ${
                    LEVEL_CLASSES[demandLevel(day.score)]
                  }`}
                >
                  <Flame size={11} /> {day.events.length} {day.events.length === 1 ? "event" : "events"}
                </span>
              </div>
              <p className="font-display font-bold text-gray-900 text-sm">{formatDate(day.date)}</p>
              <p className="text-xs text-gray-500 leading-snug">{day.events.map((e) => e.name).join(", ")}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function EventRow({ event: e, km }: { event: LocalEvent; km: number }) {
  return (
    <li className="rounded-xl border border-pink-200 bg-white p-4 flex flex-col sm:flex-row sm:items-start gap-3">
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <h4 className="font-display font-bold text-gray-900">
            {/* Eventfinda's terms: each listing links to its event page. */}
            <a href={e.url} target="_blank" rel="noopener" className="inline-block py-3 -my-3 lg:py-0 lg:my-0 hover:underline underline-offset-2">
              {e.name}
            </a>
          </h4>
          {e.size === "large" && <HighDemandTag />}
        </div>
        <p className="flex items-center gap-1.5 text-sm text-gray-700">
          <CalendarDays size={14} className="shrink-0 text-gray-400" /> {whenText(e)}
        </p>
        <p className="flex items-center gap-1.5 text-sm text-gray-500 mt-0.5">
          <MapPin size={14} className="shrink-0 text-gray-400" />
          <span className="truncate">{venueLine(e)}</span>
        </p>
      </div>
      <div className="flex flex-wrap sm:flex-col sm:items-end gap-1.5 shrink-0 text-xs">
        <span className="inline-flex items-center gap-1 text-gray-600">
          <Ruler size={13} /> {formatDistance(km)} away
        </span>
        <span className="inline-block bg-gray-900/8 text-gray-700 font-display font-semibold px-2.5 py-1 rounded-full">
          {CATEGORY_LABELS[e.category]}
        </span>
        <span
          className="inline-flex items-center gap-1 bg-gold-600 text-gray-900 font-display font-semibold px-2.5 py-1 rounded-full"
          title={`Estimated ${SIZE_LABELS[e.size].attendance}, from the venue and type of event`}
        >
          <Users size={12} /> Est. {SIZE_LABELS[e.size].label.toLowerCase()}
        </span>
      </div>
    </li>
  );
}

function FilterChips<T extends string>({
  label,
  values,
  labelFor,
  selected,
  onToggle,
  onClear,
}: {
  label: string;
  values: T[];
  labelFor: (value: T) => string;
  selected: Set<T>;
  onToggle: (value: T) => void;
  onClear: () => void;
}) {
  const chip = (active: boolean) =>
    `${smallButton} border ${
      active ? "bg-gray-900 border-gray-900 text-white" : "bg-white border-pink-200 text-gray-700 hover:bg-gold-600"
    }`;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs font-medium text-gray-500 w-16 shrink-0">{label}</span>
      <button onClick={onClear} className={chip(selected.size === 0)} aria-pressed={selected.size === 0}>
        All
      </button>
      {values.map((v) => (
        <button key={v} onClick={() => onToggle(v)} className={chip(selected.has(v))} aria-pressed={selected.has(v)}>
          {labelFor(v)}
        </button>
      ))}
    </div>
  );
}

function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: readonly (readonly [T, string] | readonly [T, string, LucideIcon])[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="inline-flex rounded-full bg-gray-900/8 p-1">
      {options.map(([id, label, Icon]) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          aria-pressed={value === id}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-display font-semibold whitespace-nowrap transition-colors ${
            value === id ? "bg-gray-900 text-white" : "text-gray-600 hover:text-gray-900"
          }`}
        >
          {Icon && <Icon size={14} />} {label}
        </button>
      ))}
    </div>
  );
}
