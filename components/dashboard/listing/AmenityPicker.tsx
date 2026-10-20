"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Plus, Search, X } from "lucide-react";
import { COMMON_AMENITIES, amenityName, searchAmenities } from "@/lib/listing/amenities";
import { INPUT_LIMITS } from "@/lib/listing/types";
import { labelClass, smallButton } from "../cleaning/ui";

const chip = `${smallButton} border`;
const on = "bg-gray-900 border-gray-900 text-white";
const off = "bg-white border-gray-900/15 text-gray-700 hover:border-gray-900/40 hover:text-gray-900";

// The most common Airbnb amenities as one row of chips, plus "Add more":
// a search over Airbnb's full list that also takes anything typed.
// Added amenities show as chips with an × to remove them.
export default function AmenityPicker({
  selected,
  onAdd,
  onRemove,
}: {
  selected: string[];
  onAdd: (name: string) => void;
  onRemove: (name: string) => void;
}) {
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const has = (name: string) => selected.some((s) => s.toLowerCase() === name.toLowerCase());
  const added = selected.filter((s) => !COMMON_AMENITIES.includes(s));
  const full = selected.length >= INPUT_LIMITS.amenities;

  const typed = query.trim().replace(/\s+/g, " ");
  const matches = searchAmenities(typed, selected, 6);
  // Offer the typed text itself unless it's already an amenity on the list.
  const known = typed ? amenityName(typed) : null;
  const options = [...matches, ...(typed && !known && !has(typed) ? [typed] : [])];
  const custom = (option: string) => option === typed && !known;

  useEffect(() => {
    if (searching) inputRef.current?.focus();
  }, [searching]);

  const pick = (option: string) => {
    if (full) return;
    onAdd(option);
    setQuery("");
    setActive(0);
    inputRef.current?.focus();
  };
  const close = () => {
    setSearching(false);
    setQuery("");
  };

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className={labelClass} id="amenities-label">
          Amenities
        </span>
        <span className="text-xs text-gray-500">{selected.length} selected</span>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="amenities-label">
        {COMMON_AMENITIES.map((name) => {
          const isOn = has(name);
          return (
            <button
              key={name}
              type="button"
              onClick={() => (isOn ? onRemove(name) : onAdd(name))}
              aria-pressed={isOn}
              disabled={!isOn && full}
              className={`${chip} ${isOn ? on : off}`}
            >
              {isOn && <Check size={11} />} {name}
            </button>
          );
        })}
        {added.map((name) => (
          <span key={name} className={`${chip} ${on} pr-1.5`}>
            {name}
            <button
              type="button"
              onClick={() => onRemove(name)}
              aria-label={`Remove ${name}`}
              className="-my-1 ml-0.5 rounded-full p-0.5 text-white/70 hover:bg-white/20 hover:text-white"
            >
              <X size={11} />
            </button>
          </span>
        ))}
      </div>

      {!searching ? (
        <button
          type="button"
          onClick={() => setSearching(true)}
          disabled={full}
          className={`${smallButton} mt-2 -ml-1 text-gray-600 hover:text-gray-900`}
        >
          <Plus size={13} /> Add more
        </button>
      ) : (
        <div className="relative mt-2 max-w-sm">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" && options.length) {
                e.preventDefault();
                setActive((a) => (a + 1) % options.length);
              } else if (e.key === "ArrowUp" && options.length) {
                e.preventDefault();
                setActive((a) => (a - 1 + options.length) % options.length);
              } else if (e.key === "Enter") {
                // Never submit the whole form from here.
                e.preventDefault();
                if (options[active]) pick(options[active]);
              } else if (e.key === "Escape") {
                e.preventDefault();
                close();
              }
            }}
            onBlur={(e) => {
              // Clicking an option moves focus into the list: stay open.
              if (!e.relatedTarget?.closest("[data-amenity-options]") && !query) close();
            }}
            maxLength={INPUT_LIMITS.amenity}
            placeholder="Search amenities, e.g. dishwasher"
            role="combobox"
            aria-expanded={options.length > 0}
            aria-controls="amenity-options"
            aria-activedescendant={options.length ? `amenity-option-${active}` : undefined}
            aria-label="Search amenities"
            className="w-full rounded-full border border-pink-200 bg-white pl-8 pr-8 py-1.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900/20"
          />
          <button
            type="button"
            onClick={close}
            aria-label="Close search"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-gray-400 hover:text-gray-900"
          >
            <X size={13} />
          </button>
          {options.length > 0 && (
            <ul
              id="amenity-options"
              role="listbox"
              data-amenity-options
              className="absolute z-20 mt-1 w-full overflow-hidden rounded-2xl border border-pink-200 bg-white py-1 shadow-lg"
            >
              {options.map((option, i) => (
                <li
                  key={option}
                  id={`amenity-option-${i}`}
                  role="option"
                  aria-selected={i === active}
                  tabIndex={-1}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(option)}
                  className={`flex cursor-pointer items-center gap-2 px-3.5 py-1.5 text-sm ${
                    i === active ? "bg-gray-900/8 text-gray-900" : "text-gray-700"
                  }`}
                >
                  {custom(option) ? (
                    <>
                      <Plus size={13} className="shrink-0 text-gray-400" />
                      <span>
                        Add &ldquo;{option}&rdquo;
                      </span>
                    </>
                  ) : (
                    option
                  )}
                </li>
              ))}
            </ul>
          )}
          {typed && options.length === 0 && (
            <p className="mt-1 px-3 text-xs text-gray-500">Already added.</p>
          )}
        </div>
      )}
    </div>
  );
}
