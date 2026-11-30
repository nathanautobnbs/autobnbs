"use client";

import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { HOST_TOOLS_PLAN, clampProperties } from "@/lib/billing/plans";

// Number of properties, with − / + buttons and a typed value that's
// clamped to the plan's limits when the field loses focus.
export default function PropertyStepper({
  value,
  onChange,
  id,
}: {
  value: number;
  onChange: (value: number) => void;
  id?: string;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const { minProperties: min, maxProperties: max } = HOST_TOOLS_PLAN;

  const button =
    "w-11 h-11 rounded-full flex items-center justify-center bg-gray-900/8 border border-gray-900/15 text-gray-900 hover:bg-gray-900/15 transition-colors disabled:opacity-40 disabled:cursor-not-allowed";

  return (
    <div className="inline-flex items-center gap-2">
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min} className={button} aria-label="One fewer property">
        <Minus size={16} />
      </button>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== "" && n >= min && n <= max && Number.isInteger(n)) onChange(n);
        }}
        onBlur={() => {
          const n = clampProperties(Number(text));
          setText(String(n));
          onChange(n);
        }}
        className="w-16 rounded-xl border border-pink-200 px-2 py-2 text-center font-display font-bold text-lg text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-gray-900/20 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        aria-label="Number of properties"
      />
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} className={button} aria-label="One more property">
        <Plus size={16} />
      </button>
    </div>
  );
}
