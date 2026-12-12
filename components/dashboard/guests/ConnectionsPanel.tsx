"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, Check, CheckCircle2, Copy, House, PlugZap } from "lucide-react";
import { sectionHeading, smallButton } from "../cleaning/ui";
import { GUEST_REPLIES_DEMO } from "@/lib/guest-replies/source";
import { guestRepliesRepository } from "@/lib/guest-replies/repository";
import { houseInfoCompleteness, isMostlyEmpty } from "@/lib/guest-replies/houseInfoSections";
import { CO_HOST_EMAIL } from "@/lib/legal";
import { useGuestReplies } from "./GuestRepliesContext";

type Completeness = { filled: number; total: number };

export default function ConnectionsPanel({ onOpenHouseInfo }: { onOpenHouseInfo: (propertyId: string) => void }) {
  const { snapshot, usingOwnProperties } = useGuestReplies();
  const [completeness, setCompleteness] = useState<Record<string, Completeness>>({});

  // House info for each connected property: the AI is live on those, so a
  // mostly empty guide means most questions come back to the host.
  const connectedIds = snapshot ? snapshot.properties.filter((p) => snapshot.connections[p.id] === "connected").map((p) => p.id).join(",") : "";
  useEffect(() => {
    if (!connectedIds) return;
    let cancelled = false;
    Promise.all(
      connectedIds.split(",").map((id) =>
        guestRepliesRepository
          .loadHouseInfo(id)
          .then((info) => [id, houseInfoCompleteness(info)] as const)
          .catch(() => null),
      ),
    ).then((rows) => {
      if (!cancelled) setCompleteness(Object.fromEntries(rows.filter((r): r is NonNullable<typeof r> => r !== null)));
    });
    return () => {
      cancelled = true;
    };
  }, [connectedIds]);

  if (!snapshot) return null;
  const { properties, connections } = snapshot;
  const notConnected = properties.filter((p) => connections[p.id] !== "connected");

  return (
    <div className="space-y-5">
      <div className="glass-card rounded-2xl p-6">
        <h3 className={sectionHeading}>Connected properties</h3>
        <p className="text-gray-500 text-sm mt-0.5 mb-4">
          The AI can only read and reply to Airbnb messages for connected properties.
        </p>
        <ul className="divide-y divide-pink-100">
          {properties.map((p) => {
            const connected = connections[p.id] === "connected";
            const info = completeness[p.id];
            const thin = connected && info !== undefined && isMostlyEmpty(info);
            return (
              <li key={p.id} className="py-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-gold-600 flex items-center justify-center shrink-0">
                    <House size={17} className="text-gray-900" />
                  </div>
                  <span className="flex-1 min-w-0 font-medium text-sm text-gray-900 truncate">{p.name}</span>
                  <span
                    className={`shrink-0 inline-flex items-center gap-1 text-xs font-display font-semibold px-2.5 py-1 rounded-full ${
                      connected ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-red-50 text-red-800 border border-red-200"
                    }`}
                  >
                    {connected ? <CheckCircle2 size={12} /> : <PlugZap size={12} />}
                    {connected ? "Connected" : connections[p.id] === "disconnected" ? "Disconnected" : "Not connected"}
                  </span>
                </div>
                {thin && (
                  <div
                    role="note"
                    className="mt-2.5 sm:ml-12 flex flex-col sm:flex-row sm:items-center gap-2.5 rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-sm text-amber-900"
                  >
                    <AlertTriangle size={16} className="hidden sm:block shrink-0 text-amber-700" aria-hidden />
                    <p className="flex-1 min-w-0">
                      <strong>House info is mostly empty</strong> ({info.filled} of {info.total} sections filled). The AI
                      is live here but will pass most guest questions to you.
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenHouseInfo(p.id)}
                      className={`${smallButton} self-start sm:self-auto shrink-0 bg-gray-900 text-white hover:bg-gray-800`}
                    >
                      Fill in house info <ArrowRight size={13} />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {GUEST_REPLIES_DEMO && !usingOwnProperties && (
          <p className="text-xs text-gray-500 mt-3">
            These are sample properties. Add your own under Properties and they&apos;ll show here.
          </p>
        )}
      </div>

      {notConnected.length > 0 && (
        <div className="glass-card rounded-2xl p-6">
          <h3 className={sectionHeading}>Connect {notConnected.length === 1 ? notConnected[0].name : "your other properties"}</h3>
          <p className="text-gray-500 text-sm mt-0.5 mb-5">Do this once for each listing.</p>
          <CoHostSteps />
        </div>
      )}
    </div>
  );
}

// How to connect a listing (also "Reconnect" on a property's page).
export function CoHostSteps() {
  return (
    <ol className="space-y-4">
      <Step n={1} title={`Add ${CO_HOST_EMAIL} as a co-host in Airbnb`}>
        In Airbnb, open the listing, go to <strong>Co-hosts</strong>, choose <strong>Invite a co-host</strong> and enter
        exactly <CopyEmail />. This is our co-host account; don&apos;t invite anyone else.
      </Step>
      <Step n={2} title="Give us messaging access">
        When choosing permissions, allow access to <strong>guest messaging</strong>.
      </Step>
      <Step n={3} title="We'll confirm the connection">
        We accept the invite and check that messages come through, then the property shows as Connected here.
      </Step>
    </ol>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="w-7 h-7 rounded-full bg-gray-900 text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
        {n}
      </span>
      <div className="pt-0.5">
        <p className="font-display font-semibold text-sm text-gray-900">{title}</p>
        <p className="text-sm text-gray-600 mt-0.5">{children}</p>
      </div>
    </li>
  );
}

function CopyEmail() {
  const [copied, setCopied] = useState(false);
  return (
    <span className="inline-flex items-center gap-1 align-middle">
      <strong>{CO_HOST_EMAIL}</strong>
      <button
        type="button"
        onClick={() =>
          navigator.clipboard
            ?.writeText(CO_HOST_EMAIL)
            .then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
            .catch(() => {})
        }
        className={`${smallButton} px-2 py-1 text-gray-600 hover:bg-gold-600`}
        aria-label="Copy email address"
      >
        {copied ? <Check size={12} /> : <Copy size={12} />}
        {copied ? "Copied" : "Copy"}
      </button>
    </span>
  );
}
