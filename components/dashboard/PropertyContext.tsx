"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { loadPropertyList } from "@/lib/cleaning/supabaseRepository";
import type { SchedulerProperty } from "@/lib/cleaning/types";
import { browserSupabase, currentUserId } from "@/lib/supabase/browser";

// The dashboard's property switcher: which of the host's properties every
// tool is showing (null: all of them). Saved per user in
// dashboard_preferences (supabase/property_profiles.sql), so it's the same
// on every page, after a reload and on another device, and mirrored in
// this browser's storage in case that table can't be read.

type PropertySelection = {
  properties: SchedulerProperty[];
  selectedId: string | null;
  selected: SchedulerProperty | undefined;
  select: (id: string | null) => void;
  // Re-reads the properties after one is added, edited or removed.
  refresh: () => Promise<void>;
};

const PropertyContext = createContext<PropertySelection | null>(null);

export function usePropertySelection(): PropertySelection {
  const ctx = useContext(PropertyContext);
  if (!ctx) throw new Error("usePropertySelection must be used inside PropertyProvider");
  return ctx;
}

// For components that also render outside the dashboard (e.g. the demo).
export const useOptionalPropertySelection = () => useContext(PropertyContext);

const storageKey = (userId: string) => `autobnbs:selectedProperty:${userId}`;

function readLocal(userId: string): string | null | undefined {
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    return raw === null ? undefined : raw === "all" ? null : raw;
  } catch {
    return undefined;
  }
}

function writeLocal(userId: string, id: string | null) {
  try {
    window.localStorage.setItem(storageKey(userId), id ?? "all");
  } catch {
    // Storage blocked: the account copy still has it.
  }
}

// undefined: nothing saved (or the table couldn't be read).
async function loadSaved(userId: string): Promise<string | null | undefined> {
  const { data, error } = await browserSupabase()
    .from("dashboard_preferences")
    .select("selected_property_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("Supabase: load the selected property failed:", error.message);
    return undefined;
  }
  return data ? (data as { selected_property_id: string | null }).selected_property_id : undefined;
}

async function saveSelection(userId: string, id: string | null) {
  writeLocal(userId, id);
  const { error } = await browserSupabase()
    .from("dashboard_preferences")
    .upsert({ user_id: userId, selected_property_id: id, updated_at: new Date().toISOString() });
  if (error) console.error("Supabase: save the selected property failed:", error.message);
}

export function PropertyProvider({
  initialPropertyId,
  children,
}: {
  // From the address (/dashboard/properties/<id> or ?property=<id>); wins
  // over the saved choice.
  initialPropertyId?: string;
  children: React.ReactNode;
}) {
  const [properties, setProperties] = useState<SchedulerProperty[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const userId = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    const list = await loadPropertyList();
    setProperties(list);
    // A property that's been removed falls back to all of them.
    setSelectedId((id) => (id && !list.some((p) => p.id === id) ? null : id));
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const id = await currentUserId();
        userId.current = id;
        const [list, saved] = await Promise.all([loadPropertyList(), loadSaved(id)]);
        if (cancelled) return;
        const wanted = initialPropertyId ?? (saved !== undefined ? saved : readLocal(id)) ?? null;
        const valid = wanted && list.some((p) => p.id === wanted) ? wanted : null;
        setProperties(list);
        setSelectedId(valid);
        if (initialPropertyId && valid) saveSelection(id, valid);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Couldn't load your properties.");
      }
    })();
    return () => {
      cancelled = true;
    };
    // Only on first load: later changes go through select().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const select = useCallback((id: string | null) => {
    setSelectedId(id);
    if (userId.current) saveSelection(userId.current, id);
  }, []);

  const value = useMemo<PropertySelection | null>(
    () =>
      properties && {
        properties,
        selectedId,
        selected: properties.find((p) => p.id === selectedId),
        select,
        refresh,
      },
    [properties, selectedId, select, refresh]
  );

  if (!value) {
    return (
      <section className="pt-24 lg:pt-28 pb-16 bg-navy-800 min-h-screen flex items-center justify-center">
        <p className={`flex items-center gap-2 text-sm ${error ? "text-red-700" : "text-gray-500"}`} role={error ? "alert" : undefined}>
          {error ?? (
            <>
              <Loader2 size={16} className="animate-spin" /> Loading your dashboard…
            </>
          )}
        </p>
      </section>
    );
  }
  return <PropertyContext.Provider value={value}>{children}</PropertyContext.Provider>;
}
