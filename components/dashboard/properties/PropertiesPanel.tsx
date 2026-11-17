"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, ArrowRight, Loader2, Plus } from "lucide-react";
import { cleaningRepository as repo } from "@/lib/cleaning/repository";
import { nextCheckIn, saveProperty, syncPropertyCalendar } from "@/lib/cleaning/properties";
import { formatDate, todayISO } from "@/lib/cleaning/dates";
import type { CleaningData, SchedulerProperty } from "@/lib/cleaning/types";
import { HOST_TOOLS_PLAN, formatPrice, gstLabel } from "@/lib/billing/plans";
import type { GuestRepliesSnapshot } from "@/lib/guest-replies/types";
import { StatusDot, calendarStatus, guestStatus, type Status } from "./status";
import { areaOf } from "@/lib/properties/labels";
import { sectionHeading } from "../cleaning/ui";
import { useGuestReplies } from "../guests/GuestRepliesContext";
import { usePlan } from "../PlanContext";
import { usePropertySelection } from "../PropertyContext";
import CoverPhoto from "./CoverPhoto";
import PropertyForm from "./PropertyForm";

// The host's properties as cards: the same Supabase rows every tool
// (cleaning, events, guest replies) reads. Each card opens the property's
// page, where everything about it is edited.
export default function PropertiesPanel({ onOpenProfile }: { onOpenProfile: (id: string) => void }) {
  const [data, setData] = useState<CleaningData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const { propertyLimit, openBilling } = usePlan();
  const { snapshot } = useGuestReplies();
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

  const { properties } = data;
  const atLimit = properties.length >= propertyLimit;
  const extraPrice = `${formatPrice(HOST_TOOLS_PLAN.additionalPropertyPrice)} a month ${gstLabel()}`;
  const left = propertyLimit - properties.length;
  // Over the plan's limit, adding one goes through Billing first.
  const add = () => (atLimit ? openBilling() : setAdding(true));

  const create = async (property: SchedulerProperty) => {
    await saveProperty(property, undefined);
    await Promise.all([refresh(), refreshSwitcher().catch(() => {})]);
  };
  const syncNew = async (property: SchedulerProperty) => {
    await syncPropertyCalendar(property).catch(() => {});
    await refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className={sectionHeading}>Your properties</h2>
          <p className="text-sm text-gray-500 mt-0.5">
            {properties.length} of {propertyLimit} on your plan ·{" "}
            {atLimit ? `adding another is ${extraPrice}` : `${left} more included`}
          </p>
        </div>
        {!adding && (
          <button
            type="button"
            onClick={add}
            className="inline-flex items-center gap-1.5 min-h-11 px-5 rounded-full bg-gray-900 text-white font-display font-semibold text-sm hover:bg-gray-800"
          >
            <Plus size={16} /> Add property
          </button>
        )}
      </div>

      {adding && (
        <section className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
          <h3 className="font-display font-bold text-gray-900 mb-4">Add a property</h3>
          <PropertyForm
            property={null}
            onSave={create}
            onSync={syncNew}
            onCancel={() => setAdding(false)}
            onSaved={() => setAdding(false)}
          />
        </section>
      )}

      <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {properties.map((p) => (
          <li key={p.id}>
            <PropertyCard property={p} data={data} snapshot={snapshot} onOpen={() => onOpenProfile(p.id)} />
          </li>
        ))}
        {!adding && (
          <li>
            <button
              type="button"
              onClick={add}
              className="w-full h-full min-h-[18rem] rounded-2xl border-2 border-dashed border-gray-300 bg-white/50 hover:border-gray-400 hover:bg-white flex flex-col items-center justify-center gap-3 p-6 text-center transition-colors"
            >
              <span className="w-12 h-12 rounded-full bg-host text-gray-900 flex items-center justify-center" aria-hidden>
                <Plus size={22} />
              </span>
              <span className="font-display font-bold text-gray-900">Add a property</span>
              <span className="text-sm text-gray-500">{atLimit ? extraPrice : `Included in your plan (${left} left)`}</span>
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

function PropertyCard({
  property: p,
  data,
  snapshot,
  onOpen,
}: {
  property: SchedulerProperty;
  data: CleaningData;
  snapshot: GuestRepliesSnapshot | null;
  onOpen: () => void;
}) {
  const cleaner = data.cleaners.find((c) => c.id === p.defaultCleanerId);
  const next = nextCheckIn(data.bookings[p.id], todayISO());
  const guests = guestStatus(p.id, snapshot);
  const lines: Status[] = [
    calendarStatus(p),
    cleaner ? { ok: true, label: `Cleaner: ${cleaner.name}` } : { ok: false, label: "No cleaner set" },
    ...(guests ? [guests] : []),
  ];
  const area = areaOf(p);

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open ${p.name}`}
      className="group w-full h-full text-left rounded-2xl border border-gray-200 bg-white overflow-hidden flex flex-col shadow-sm hover:shadow-md hover:border-gray-300 transition-shadow"
    >
      <CoverPhoto propertyId={p.id} name={p.name} className="w-full aspect-[16/10]" />
      <div className="p-4 flex-1 flex flex-col">
        <p className="font-display font-bold text-gray-900 truncate">{p.name}</p>
        <p className="text-sm text-gray-500 truncate">{area || (p.address ? p.address : "No address yet")}</p>
        <ul className="mt-3 space-y-2 text-sm">
          {lines.map((l) => (
            <li key={l.label} className="flex items-center gap-2 min-w-0">
              <StatusDot ok={l.ok} />
              <span className={`truncate ${l.ok ? "text-gray-700" : "text-gray-900"}`}>{l.label}</span>
            </li>
          ))}
        </ul>
        <div className="mt-auto pt-3">
          <div className="border-t border-gray-100 pt-3 flex items-center justify-between gap-2 text-sm">
            <span className="text-gray-700 truncate">
              {next ? (
                <>
                  Next check-in <span className="font-semibold text-gray-900">{formatDate(next).replace(/ \d{4}$/, "")}</span>
                </>
              ) : (
                "No check-ins coming up"
              )}
            </span>
            <ArrowRight size={16} className="shrink-0 text-gray-400 group-hover:text-gray-900 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </div>
      </div>
    </button>
  );
}
