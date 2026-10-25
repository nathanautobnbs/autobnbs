"use client";

import { useState } from "react";
import { Check, CheckCircle2, Copy, House, PlugZap } from "lucide-react";
import { sectionHeading, smallButton } from "../cleaning/ui";
import { GUEST_REPLIES_DEMO } from "@/lib/guest-replies/source";
import { CO_HOST_EMAIL } from "@/lib/legal";
import { useGuestReplies } from "./GuestRepliesContext";

export default function ConnectionsPanel() {
  const { snapshot, usingOwnProperties } = useGuestReplies();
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
            return (
              <li key={p.id} className="flex items-center gap-3 py-3">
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
                  {connected ? "Connected" : "Not connected"}
                </span>
              </li>
            );
          })}
        </ul>
        {GUEST_REPLIES_DEMO && !usingOwnProperties && (
          <p className="text-xs text-gray-500 mt-3">
            These are sample properties. Add your own in the Cleaning Scheduler and they&apos;ll show here.
          </p>
        )}
      </div>

      {notConnected.length > 0 && (
        <div className="glass-card rounded-2xl p-6">
          <h3 className={sectionHeading}>Connect {notConnected.length === 1 ? notConnected[0].name : "your other properties"}</h3>
          <p className="text-gray-500 text-sm mt-0.5 mb-5">Do this once for each listing.</p>
          <ol className="space-y-4">
            <Step n={1} title="Add us as a co-host in Airbnb">
              In Airbnb, open the listing, go to <strong>Co-hosts</strong> and invite <CopyEmail />.
            </Step>
            <Step n={2} title="Give us messaging access">
              When choosing permissions, allow access to <strong>guest messaging</strong>.
            </Step>
            <Step n={3} title="We'll confirm the connection">
              We accept the invite and check that messages come through, then the property shows as Connected here.
            </Step>
          </ol>
        </div>
      )}
    </div>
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
