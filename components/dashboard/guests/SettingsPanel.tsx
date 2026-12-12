"use client";

import { useState } from "react";
import { AlertCircle, Check, Moon } from "lucide-react";
import { defaultSettings, type AISettings, type Tone } from "@/lib/guest-replies/types";
import { inputClass, sectionHeading } from "../cleaning/ui";
import { useGuestReplies } from "./GuestRepliesContext";

const TONES: { id: Tone; label: string; example: string }[] = [
  { id: "friendly", label: "Friendly", example: "Hi Sophie! The wifi password is on the fridge, enjoy your stay 😊" },
  { id: "professional", label: "Professional", example: "Hello Sophie, the wifi password is on the card on the fridge. Please let us know if you need anything." },
];

// Each change saves straight away.
export default function SettingsPanel({ propertyId }: { propertyId: string }) {
  const { settings: all, saveSettings, snapshot } = useGuestReplies();
  // HOSPITABLE_SEND_MESSAGES is off: nothing reaches guests yet.
  const testMode = !!snapshot?.testMode;
  const settings = all[propertyId] ?? defaultSettings(propertyId);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = async (patch: Partial<AISettings>) => {
    try {
      await saveSettings({ ...settings, ...patch });
      setError(null);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
    }
  };
  const quiet = settings.quietHours;

  return (
    <div className="glass-card rounded-2xl p-6">
      <div className="flex items-start justify-between gap-3 mb-2">
        <div>
          <h3 className={sectionHeading}>AI settings</h3>
          <p className="text-gray-500 text-sm mt-0.5">How the AI replies to guests at this property. Changes save as you go.</p>
          {testMode && (
            <p className="text-amber-800 text-xs mt-1">
              Automatic sending is coming soon. Until then every reply is a draft for you to copy into Airbnb.
            </p>
          )}
        </div>
        {saved && !error && (
          <span className="shrink-0 inline-flex items-center gap-1 text-xs text-emerald-700">
            <Check size={13} /> Saved
          </span>
        )}
      </div>
      {error && (
        <p className="text-sm text-red-700 flex items-center gap-1.5 mb-2">
          <AlertCircle size={14} /> {error}
        </p>
      )}

      <div className="divide-y divide-pink-100">
        <SettingRow
          title="Auto-reply"
          description="Let the AI reply to guest questions it can answer from your house info."
          control={<Switch checked={settings.autoReply} onChange={(v) => change({ autoReply: v })} label="Auto-reply" />}
        />
        <SettingRow
          title="Approve first"
          description={
            settings.autoReply
              ? "The AI writes a draft and you send, edit or discard it. Turn off to let it send replies itself."
              : "Turn on auto-reply to use this."
          }
          disabled={!settings.autoReply}
          control={
            <Switch
              checked={settings.approveFirst}
              onChange={(v) => change({ approveFirst: v })}
              disabled={!settings.autoReply}
              label="Approve first"
            />
          }
        />
        <div className="py-4">
          <p className="font-display font-semibold text-sm text-gray-900">Tone</p>
          <p className="text-sm text-gray-500 mt-0.5 mb-3">How replies sound.</p>
          <div className="grid sm:grid-cols-2 gap-2.5">
            {TONES.map((t) => (
              <button
                key={t.id}
                onClick={() => change({ tone: t.id })}
                aria-pressed={settings.tone === t.id}
                className={`text-left rounded-xl border p-3.5 transition-colors ${
                  settings.tone === t.id ? "border-gray-900 bg-gold-600/40" : "border-pink-200 bg-white hover:bg-navy-800"
                }`}
              >
                <span className="font-display font-semibold text-sm text-gray-900 flex items-center gap-1.5">
                  {settings.tone === t.id && <Check size={14} />} {t.label}
                </span>
                <span className="block text-xs text-gray-500 mt-1 italic">&ldquo;{t.example}&rdquo;</span>
              </button>
            ))}
          </div>
        </div>
        <div className="py-4">
          <SettingRow
            bare
            title={
              <span className="inline-flex items-center gap-1.5">
                <Moon size={14} /> Quiet hours
              </span>
            }
            description="No alerts about conversations that need you during these hours. The AI keeps answering what it can."
            control={
              <Switch
                checked={quiet.enabled}
                onChange={(v) => change({ quietHours: { ...quiet, enabled: v } })}
                label="Quiet hours"
              />
            }
          />
          {quiet.enabled && (
            <div className="flex flex-wrap items-center gap-2 mt-3 text-sm text-gray-600">
              <span>From</span>
              <span className="w-36">
                <input
                  type="time"
                  value={quiet.from}
                  onChange={(e) => e.target.value && change({ quietHours: { ...quiet, from: e.target.value } })}
                  className={inputClass}
                  aria-label="Quiet hours start"
                />
              </span>
              <span>to</span>
              <span className="w-36">
                <input
                  type="time"
                  value={quiet.to}
                  onChange={(e) => e.target.value && change({ quietHours: { ...quiet, to: e.target.value } })}
                  className={inputClass}
                  aria-label="Quiet hours end"
                />
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SettingRow({
  title,
  description,
  control,
  disabled,
  bare,
}: {
  title: React.ReactNode;
  description: string;
  control: React.ReactNode;
  disabled?: boolean;
  bare?: boolean;
}) {
  return (
    <div className={`flex items-start justify-between gap-4 ${bare ? "" : "py-4"} ${disabled ? "opacity-60" : ""}`}>
      <div>
        <p className="font-display font-semibold text-sm text-gray-900">{title}</p>
        <p className="text-sm text-gray-500 mt-0.5">{description}</p>
      </div>
      {control}
    </div>
  );
}

function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative shrink-0 w-11 h-6 rounded-full transition-colors disabled:cursor-not-allowed ${
        checked ? "bg-gray-900" : "bg-gray-900/15"
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-5" : ""
        }`}
      />
    </button>
  );
}
