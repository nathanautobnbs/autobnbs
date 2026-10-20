"use client";

import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { AMENITY_GROUPS } from "@/lib/listing/amenities";
import { INPUT_LIMITS } from "@/lib/listing/types";
import { inputClass, labelClass, smallButton } from "../cleaning/ui";

// Airbnb's amenities as a clickable checklist, grouped like Airbnb's own
// editor. The most common ones show first; the rest sit behind "Show more"
// (which stays open once something in it is ticked).
export default function AmenityPicker({
  selected,
  other,
  onToggle,
  onOtherChange,
}: {
  selected: string[];
  other: string;
  onToggle: (name: string) => void;
  onOtherChange: (other: string) => void;
}) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const ticked = new Set(selected);

  return (
    <fieldset>
      <legend className="flex w-full items-baseline justify-between">
        <span className={labelClass}>Amenities</span>
        <span className="text-xs text-gray-500">{selected.length} selected</span>
      </legend>
      <p className="text-xs text-gray-500 -mt-1 mb-3">Tick everything you offer. These are Airbnb&apos;s own amenity names.</p>

      <div className="rounded-2xl border border-pink-200 bg-white/60 divide-y divide-pink-200/70">
        {AMENITY_GROUPS.map((group) => {
          const showMore = open.has(group.id) || group.more.some((n) => ticked.has(n));
          const names = showMore ? [...group.common, ...group.more] : group.common;
          const count = [...group.common, ...group.more].filter((n) => ticked.has(n)).length;
          return (
            <div key={group.id} className="px-4 py-3">
              <p className="text-xs font-display font-semibold text-gray-500 uppercase tracking-widest mb-2">
                {group.label}
                {count > 0 && <span className="ml-1.5 normal-case tracking-normal text-gray-900">· {count}</span>}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {names.map((name) => {
                  const on = ticked.has(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => onToggle(name)}
                      aria-pressed={on}
                      className={`${smallButton} border ${
                        on
                          ? "bg-gray-900 border-gray-900 text-white"
                          : "bg-white border-gray-900/15 text-gray-700 hover:border-gray-900/40 hover:text-gray-900"
                      }`}
                    >
                      {on && <Check size={11} />} {name}
                    </button>
                  );
                })}
                {group.more.length > 0 && !group.more.some((n) => ticked.has(n)) && (
                  <button
                    type="button"
                    onClick={() =>
                      setOpen((prev) => {
                        const next = new Set(prev);
                        if (next.has(group.id)) next.delete(group.id);
                        else next.add(group.id);
                        return next;
                      })
                    }
                    aria-expanded={showMore}
                    className={`${smallButton} text-gray-500 hover:text-gray-900`}
                  >
                    {showMore ? "Show less" : `Show more (${group.more.length})`}
                    <ChevronDown size={12} className={showMore ? "rotate-180 transition-transform" : "transition-transform"} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <label className="block mt-3">
        <span className={labelClass}>
          Other <span className="font-normal text-gray-400">(anything not listed above)</span>
        </span>
        <input
          value={other}
          onChange={(e) => onOtherChange(e.target.value)}
          maxLength={INPUT_LIMITS.amenitiesOther}
          placeholder="e.g. trampoline, heat pump, surfboard rack"
          className={inputClass}
        />
      </label>
    </fieldset>
  );
}
