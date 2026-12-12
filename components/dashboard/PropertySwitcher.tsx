"use client";

import { ChevronDown, House } from "lucide-react";
import { propertyLabel } from "@/lib/properties/labels";
import { usePropertySelection } from "./PropertyContext";

const ALL = "all";

// The dashboard's property switcher (top of the dashboard on desktop, the
// mobile menu bar on phones): every tool filters to the property chosen
// here, or shows all of them. A native select, so phones get their own
// picker.
// `compact`: the slim version for the dashboard's top bar.
export default function PropertySwitcher({ compact = false }: { compact?: boolean }) {
  const { properties, selectedId, select } = usePropertySelection();
  if (properties.length === 0) return null;

  return (
    <label
      className={`relative flex items-center gap-3 text-gray-900 focus-within:ring-2 focus-within:ring-gray-900/30 ${
        compact ? "rounded-full border border-gray-200 bg-white hover:border-gray-300 min-h-10 px-3.5" : "glass-card rounded-2xl min-h-12 px-4"
      }`}
    >
      <House size={compact ? 16 : 18} className="shrink-0" aria-hidden />
      <span className="flex-1 min-w-0">
        {!compact && <span className="block text-xs text-gray-500 leading-tight">Property</span>}
        <span className="block font-display font-semibold text-sm truncate">
          {selectedId ? propertyLabel(properties.find((p) => p.id === selectedId) ?? properties[0]) : "All properties"}
        </span>
      </span>
      <ChevronDown size={18} className="shrink-0" aria-hidden />
      {/* Invisible over the whole card, so tapping anywhere opens it. */}
      <select
        value={selectedId ?? ALL}
        onChange={(e) => select(e.target.value === ALL ? null : e.target.value)}
        aria-label="Property"
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      >
        <option value={ALL}>All properties</option>
        {properties.map((p) => (
          <option key={p.id} value={p.id}>
            {propertyLabel(p)}
          </option>
        ))}
      </select>
    </label>
  );
}

// For tools that work on one property at a time (Listing Optimiser, Image
// Refinery, Walkthrough Builder) while "All properties" is selected, or
// before any property exists.
export function ChooseProperty({ tool, onAddProperty }: { tool: string; onAddProperty?: () => void }) {
  const { properties, select } = usePropertySelection();
  return (
    <div className="glass-card rounded-2xl p-6 sm:p-8">
      <div className="w-12 h-12 rounded-2xl bg-gold-600 flex items-center justify-center mb-4">
        <House size={22} className="text-gray-900" />
      </div>
      {properties.length === 0 ? (
        <>
          <h3 className="font-display font-bold text-lg text-gray-900">Add a property first</h3>
          <p className="text-sm text-gray-500 mt-1">
            The {tool} saves your work to a property, so it&apos;s there next time.
          </p>
          {onAddProperty && (
            <button
              type="button"
              onClick={onAddProperty}
              className="mt-4 inline-flex items-center gap-2 bg-gray-900 text-white font-display font-semibold text-sm px-5 min-h-11 rounded-full hover:bg-gray-800"
            >
              Go to Properties
            </button>
          )}
        </>
      ) : (
        <>
          <h3 className="font-display font-bold text-lg text-gray-900">Which property is this for?</h3>
          <p className="text-sm text-gray-500 mt-1">
            The {tool} saves your work to each property. Choose one here or in the property switcher.
          </p>
          <ul className="mt-4 grid sm:grid-cols-2 gap-2">
            {properties.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => select(p.id)}
                  className="w-full text-left rounded-xl border border-pink-200 bg-white px-4 min-h-12 py-2 text-sm font-medium text-gray-900 hover:bg-gold-600"
                >
                  {propertyLabel(p)}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
