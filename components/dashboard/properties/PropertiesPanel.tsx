"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { cleaningRepository as repo } from "@/lib/cleaning/repository";
import { saveProperty, syncPropertyCalendar } from "@/lib/cleaning/properties";
import type { CleaningData, SchedulerProperty } from "@/lib/cleaning/types";
import PropertySettings, { type SyncState } from "../cleaning/PropertySettings";
import { ICalHelp } from "../cleaning/CleaningScheduler";
import { usePlan } from "../PlanContext";
import { usePropertySelection } from "../PropertyContext";

// The host's properties: the same Supabase rows, and the same editor, as
// the Cleaning Scheduler. Every tool (cleaning, events, guest replies)
// reads this one list.
export default function PropertiesPanel({ onOpenProfile }: { onOpenProfile?: (id: string) => void }) {
  const [data, setData] = useState<CleaningData | null>(null);
  const [sync, setSync] = useState<Record<string, SyncState>>({});
  const [error, setError] = useState<string | null>(null);
  const { propertyLimit, openBilling } = usePlan();
  // The property switcher's list follows every change made here.
  const { refresh: refreshSwitcher } = usePropertySelection();

  const refresh = useCallback(async () => {
    try {
      setData(await repo.load());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load your properties.");
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const mutate = async (write: () => Promise<void>) => {
    try {
      await write();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save your changes.");
      throw err;
    } finally {
      await Promise.all([refresh(), refreshSwitcher().catch(() => {})]);
    }
  };

  const syncProperty = async (property: SchedulerProperty) => {
    if (!property.icalUrl) return;
    setSync((s) => ({ ...s, [property.id]: { status: "syncing" } }));
    try {
      await syncPropertyCalendar(property);
      setSync((s) => ({ ...s, [property.id]: { status: "idle" } }));
    } catch (err) {
      setSync((s) => ({
        ...s,
        [property.id]: { status: "error", error: err instanceof Error ? err.message : "Sync failed." },
      }));
    }
    await refresh();
  };

  if (!data) {
    return error ? (
      <div className="glass-card rounded-2xl p-10 flex flex-col items-center justify-center text-sm gap-3" role="alert">
        <p className="flex items-center gap-2 text-red-600">
          <AlertCircle size={16} /> {error}
        </p>
        <button
          onClick={() => {
            setError(null);
            refresh();
          }}
          className="text-gray-900 underline"
        >
          Try again
        </button>
      </div>
    ) : (
      <div className="glass-card rounded-2xl p-10 flex items-center justify-center text-gray-500 text-sm gap-2">
        <Loader2 size={16} className="animate-spin" /> Loading your properties…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ICalHelp />

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 flex items-start gap-2.5 text-sm text-red-800">
          <AlertCircle size={16} className="shrink-0 mt-0.5" /> {error}
        </div>
      )}

      <PropertySettings
        properties={data.properties}
        cleaners={data.cleaners}
        bookings={data.bookings}
        sync={sync}
        onSave={(property) => mutate(() => saveProperty(property, data.properties.find((p) => p.id === property.id)))}
        onDelete={(id) => mutate(() => repo.deleteProperty(id))}
        onSync={syncProperty}
        propertyLimit={propertyLimit}
        onUpgrade={openBilling}
        onOpen={onOpenProfile}
      />

      <p className="text-xs text-gray-500">
        These are the same properties the Cleaning Scheduler and AI Guest Replies use. Add your
        cleaners in the Cleaning Scheduler to set a default cleaner here.
      </p>
    </div>
  );
}
