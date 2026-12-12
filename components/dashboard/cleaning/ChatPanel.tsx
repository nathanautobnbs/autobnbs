"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";
import type { ChatThread, Cleaner, CleaningJob, HostDetails, SchedulerProperty } from "@/lib/cleaning/types";
import { formatDate, formatTime } from "@/lib/cleaning/dates";
import { ChatComposer, ChatMessages } from "./ChatMessages";
import { useUnreadMessages } from "./UnreadMessages";
import UsageBadge from "../usage/UsageBadge";
import Overlay from "../Overlay";
import type { MetricUsage } from "@/lib/billing/usage";

const POLL_MS = 15_000;

// Slide-out chat with the job's cleaner. Opening it marks the cleaner's
// messages as read; while open it refreshes every 15 seconds. New replies
// only count as read while the tab is actually visible: if the host has
// switched away, they stay unread (badge, sidebar dot, tab title) until
// the host comes back and sees them.
export default function ChatPanel({
  job,
  property,
  cleaner,
  host,
  onClose,
  onSent,
  emailUsage,
  onEmailed,
}: {
  job: CleaningJob;
  property: SchedulerProperty;
  cleaner: Cleaner;
  host: HostDetails;
  onClose: () => void;
  onSent: (job: CleaningJob) => void; // records that this job has a chat
  // This month's cleaning email usage (each message emails the cleaner).
  emailUsage: MetricUsage | null;
  onEmailed: () => void;
}) {
  const titleId = useId();
  const { refresh: refreshUnread, clearJob } = useUnreadMessages();
  const [thread, setThread] = useState<ChatThread | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/cleaning/messages/thread", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: job.id }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || "Couldn't load messages.");
      const next = json as ChatThread;
      setThread(next);
      setError(null);
      // The host is looking at them, so any unread cleaner messages are read.
      if (!document.hidden && next.messages.some((m) => m.sender === "cleaner" && !m.readAt)) {
        clearJob(job.id);
        await fetch("/api/cleaning/messages/read", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId: job.id }),
        }).catch(() => {});
        refreshUnread();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load messages.");
    }
  }, [job.id, refreshUnread, clearJob]);

  useEffect(() => {
    // Opening the chat clears this job's badge at once.
    clearJob(job.id);
    load();
    const timer = window.setInterval(load, POLL_MS);
    // Coming back to the tab with the chat open: show (and read) what arrived.
    const onReturn = () => {
      if (!document.hidden) load();
    };
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [load, clearJob, job.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const send = async (message: string): Promise<boolean> => {
    setWarning(null);
    try {
      const res = await fetch("/api/cleaning/messages/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: job.id,
          message,
          host: { name: host.name, email: host.email },
          cleaner: { name: cleaner.name, email: cleaner.email },
          propertyName: property.name,
          propertyAddress: property.address,
          date: job.date,
          time: job.time,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || "Your message couldn't be sent.");
      setThread((t) => (t ? { ...t, messages: [...t.messages, json.message] } : t));
      if (!json.emailed) {
        setWarning(`Saved, but the email to ${cleaner.name} couldn't be sent. They'll see it next time they open the chat.`);
      }
      onSent(job);
      return true;
    } catch (err) {
      setWarning(err instanceof Error ? err.message : "Your message couldn't be sent.");
      return false;
    } finally {
      onEmailed();
    }
  };

  const when = job.time ? `${formatDate(job.date)}, ${formatTime(job.time)}` : formatDate(job.date);

  return (
    <Overlay>
    {/* Full screen on phones; a panel down the right from sm up. dvh so the
        composer stays above the on-screen keyboard. */}
    <div className="fixed inset-x-0 top-0 h-dvh z-50 flex justify-end">
      <div className="absolute inset-0 bg-gray-900/40" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex flex-col w-full sm:w-[420px] h-full bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 pl-5 pr-2 py-2 sm:py-3 border-b border-pink-100">
          <div className="min-w-0 py-1">
            <h2 id={titleId} className="font-display font-bold text-lg text-gray-900 truncate">
              {cleaner.name}
            </h2>
            <p className="text-xs text-gray-500 truncate">
              {property.name} · {when}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-11 h-11 shrink-0 flex items-center justify-center rounded-full text-gray-500 hover:bg-gold-600 hover:text-gray-900"
            aria-label="Close chat"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 bg-navy-800" aria-live="polite">
          {thread ? (
            <ChatMessages
              thread={thread}
              viewer="host"
              emptyText={`No messages yet. Say hi to ${cleaner.name}. They'll get it by email.`}
            />
          ) : error ? null : (
            <div className="flex justify-center py-10 text-gray-500">
              <Loader2 size={18} className="animate-spin" />
            </div>
          )}
          {error && (
            <p className="mt-3 flex items-start gap-1.5 text-xs text-red-700">
              <AlertTriangle size={13} className="shrink-0 mt-px" /> {error}
            </p>
          )}
        </div>

        <div className="border-t border-pink-100 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white">
          {warning && <p className="mb-2 text-xs text-red-700">{warning}</p>}
          <ChatComposer onSend={send} placeholder={`Message ${cleaner.name}…`} autoFocus />
          <UsageBadge usage={emailUsage} className="mt-2" />
        </div>
      </div>
    </div>
    </Overlay>
  );
}
