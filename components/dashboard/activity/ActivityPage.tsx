"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { activityRepository, type ActivityItem } from "@/lib/activity/client";
import { propertyLabel } from "@/lib/properties/labels";
import { inputClass } from "../cleaning/ui";
import { usePropertySelection } from "../PropertyContext";
import { useActivity } from "./ActivityContext";
import ActivityItemRow from "./ActivityItemRow";

const PAGE = 30;

// Everything in the feed, newest first, with a property filter (starting
// on the property chosen in the switcher).
export default function ActivityPage() {
  const { properties, selectedId } = usePropertySelection();
  const { open, markAllRead, unread, latest } = useActivity();
  const [propertyId, setPropertyId] = useState<string | null>(selectedId);
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (offset: number) => {
      setLoading(true);
      try {
        const page = await activityRepository.list({ limit: PAGE, offset, propertyId });
        setItems((prev) => (offset === 0 ? page : [...(prev ?? []), ...page]));
        setMore(page.length === PAGE);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't load your activity.");
        setItems((prev) => prev ?? []);
      } finally {
        setLoading(false);
      }
    },
    [propertyId]
  );

  // Reload when the filter changes, and when the bell's view changes (new
  // items, or marked read).
  useEffect(() => {
    load(0);
  }, [load, latest]);

  const names = Object.fromEntries(properties.map((p) => [p.id, p.name]));

  return (
    <div className="glass-card rounded-2xl p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <label className="block w-full sm:w-72">
          <span className="block text-xs font-medium text-gray-500 mb-1">Property</span>
          <select
            value={propertyId ?? ""}
            onChange={(e) => setPropertyId(e.target.value || null)}
            className={inputClass}
          >
            <option value="">All properties</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {propertyLabel(p)}
              </option>
            ))}
          </select>
        </label>
        {unread > 0 && (
          <button type="button" onClick={() => markAllRead()} className="min-h-11 px-3 text-sm font-display font-semibold text-gray-700 hover:text-gray-900 hover:underline">
            Mark all read
          </button>
        )}
      </div>

      {error && (
        <p className="mb-3 flex items-start gap-2 text-sm text-red-700" role="alert">
          <AlertCircle size={16} className="shrink-0 mt-0.5" /> {error}
        </p>
      )}
      {items === null ? (
        <p className="flex items-center gap-2 text-sm text-gray-500">
          <Loader2 size={16} className="animate-spin" /> Loading…
        </p>
      ) : items.length === 0 ? (
        <p className="text-sm text-gray-500">
          {propertyId ? "Nothing for this property yet." : "Nothing yet. New bookings, cleans, guest messages that need you and tool results will show here."}
        </p>
      ) : (
        <ul className="-mx-3 divide-y divide-pink-100">
          {items.map((item) => (
            <li key={item.id}>
              <ActivityItemRow item={item} onOpen={open} propertyName={!propertyId && item.propertyId ? names[item.propertyId] : undefined} />
            </li>
          ))}
        </ul>
      )}
      {more && (
        <button
          type="button"
          onClick={() => load(items?.length ?? 0)}
          disabled={loading}
          className="mt-4 w-full min-h-11 rounded-xl border border-gray-900/15 text-sm font-display font-semibold text-gray-900 hover:bg-gold-600 disabled:opacity-60"
        >
          {loading ? "Loading…" : "Load more"}
        </button>
      )}
    </div>
  );
}
