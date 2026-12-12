"use client";

import { useEffect, useState } from "react";
import { AlertCircle, BookOpen, Clock, Hourglass, Inbox as InboxIcon, Loader2, MessageSquareText, PlugZap, Settings2, type LucideIcon } from "lucide-react";
import { GUEST_REPLIES_DEMO } from "@/lib/guest-replies/source";
import { inputClass } from "../cleaning/ui";
import { useGuestReplies } from "./GuestRepliesContext";
import { usePropertySelection } from "../PropertyContext";
import Inbox from "./Inbox";
import HouseInfoPanel from "./HouseInfoPanel";
import SettingsPanel from "./SettingsPanel";
import ConnectionsPanel from "./ConnectionsPanel";

type View = "inbox" | "house" | "settings" | "connections";

// For the "hours saved" estimate: roughly how long a host takes to read a
// guest question, look up the answer and reply by hand.
const MINUTES_PER_MANUAL_REPLY = 4;

const VIEWS: { id: View; label: string; icon: LucideIcon }[] = [
  { id: "inbox", label: "Guest inbox", icon: InboxIcon },
  { id: "house", label: "House info", icon: BookOpen },
  { id: "settings", label: "AI settings", icon: Settings2 },
  { id: "connections", label: "Connections", icon: PlugZap },
];

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} sec`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return s ? `${m} min ${s} sec` : `${m} min`;
}

export default function GuestReplies() {
  const { snapshot, error, needsYouUnread, refresh, usingOwnProperties } = useGuestReplies();
  const { selectedId, select } = usePropertySelection();
  const [view, setView] = useState<View>("inbox");
  // Only used for the sample properties (before the host has any); the
  // host's own follow the property switcher.
  const [propertyId, setPropertyId] = useState<string>("");

  // Pick up properties added or renamed in the Cleaning Scheduler.
  useEffect(() => {
    refresh();
  }, [refresh]);

  const properties = snapshot?.properties ?? [];
  const wanted = usingOwnProperties ? selectedId : propertyId;
  const selected = wanted && properties.some((p) => p.id === wanted) ? wanted : properties[0]?.id ?? "";
  // House info and AI settings are per property: picking one here picks it
  // in the switcher too.
  const choose = (id: string) => (usingOwnProperties ? select(id) : setPropertyId(id));

  if (!snapshot) {
    return error ? (
      <div className="glass-card rounded-2xl p-6 flex items-center gap-2 text-sm text-red-700">
        <AlertCircle size={16} /> {error}
      </div>
    ) : (
      <div className="glass-card rounded-2xl p-10 flex items-center justify-center gap-2 text-sm text-gray-500">
        <Loader2 size={18} className="animate-spin" /> Loading guest messages…
      </div>
    );
  }

  const notConnected = properties.filter((p) => snapshot.connections[p.id] !== "connected").length;
  const answered = snapshot.stats.questionsAnsweredThisMonth;
  const hoursSaved = (answered * MINUTES_PER_MANUAL_REPLY) / 60;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Stat icon={MessageSquareText} label="Questions answered this month" value={answered.toLocaleString("en-NZ")} />
        <Stat icon={Clock} label="Average reply time" value={formatDuration(snapshot.stats.averageReplySeconds)} />
        <Stat
          icon={Hourglass}
          label="Estimated time saved"
          value={`${hoursSaved.toFixed(1)} hours`}
          note={`At about ${MINUTES_PER_MANUAL_REPLY} min per reply by hand`}
        />
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-full bg-gray-900/8 p-1 self-start">
          {VIEWS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setView(id)}
              aria-pressed={view === id}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-display font-semibold whitespace-nowrap transition-colors ${
                view === id ? "bg-gray-900 text-white" : "text-gray-600 hover:text-gray-900"
              }`}
            >
              <Icon size={14} /> {label}
              {id === "inbox" && needsYouUnread > 0 && (
                <span className="w-2 h-2 rounded-full bg-red-600" aria-label={`${needsYouUnread} unread`} />
              )}
              {id === "connections" && notConnected > 0 && (
                <span className="w-2 h-2 rounded-full bg-amber-500" aria-label={`${notConnected} not connected`} />
              )}
            </button>
          ))}
        </div>
        {(view === "house" || view === "settings") && properties.length > 0 && (
          <label className="flex items-center gap-2 text-sm sm:w-72">
            <span className="text-gray-600 font-medium shrink-0">Property</span>
            <select value={selected} onChange={(e) => choose(e.target.value)} className={inputClass}>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {view === "inbox" ? (
        <Inbox />
      ) : view === "house" ? (
        <HouseInfoPanel key={selected} propertyId={selected} />
      ) : view === "settings" ? (
        <SettingsPanel key={selected} propertyId={selected} />
      ) : (
        <ConnectionsPanel
          onOpenHouseInfo={(id) => {
            choose(id);
            setView("house");
          }}
        />
      )}

      {!GUEST_REPLIES_DEMO && snapshot?.testMode && (
        <p className="text-xs text-amber-800 bg-amber-50 rounded-xl px-3 py-2 text-center">
          Automatic sending is coming soon. For now the AI drafts replies here: use Copy, then paste the reply into
          Airbnb. Nothing is sent to guests from Host Tools yet.
        </p>
      )}

      {GUEST_REPLIES_DEMO && (
        <p className="text-xs text-gray-400 text-center">
          Guest messages are sample data for now. Replies you send here aren&apos;t sent to guests yet.
        </p>
      )}
    </div>
  );
}

function Stat({ icon: Icon, label, value, note }: { icon: LucideIcon; label: string; value: string; note?: string }) {
  return (
    <div className="glass-card rounded-2xl p-5 flex items-start gap-3">
      <div className="w-10 h-10 rounded-xl bg-gold-600 flex items-center justify-center shrink-0">
        <Icon size={19} className="text-gray-900" />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-gray-500">{label}</p>
        <p className="font-display font-bold text-xl text-gray-900 mt-0.5">{value}</p>
        {note && <p className="text-[11px] text-gray-400 mt-0.5">{note}</p>}
      </div>
    </div>
  );
}
