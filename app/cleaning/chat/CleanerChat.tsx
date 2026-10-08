"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import type { ChatThread } from "@/lib/cleaning/types";
import { ChatComposer, ChatMessages } from "@/components/dashboard/cleaning/ChatMessages";

const POLL_MS = 15_000;

export default function CleanerChat({
  token,
  hostName,
  cleanerName,
  propertyName,
  when,
}: {
  token: string;
  hostName: string;
  cleanerName: string;
  propertyName: string;
  when: string;
}) {
  const [thread, setThread] = useState<ChatThread | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fatal, setFatal] = useState(false); // link stopped working (e.g. expired)
  const hostFirst = hostName.trim().split(/\s+/)[0] || "your host";

  const load = useCallback(async () => {
    if (document.hidden) return;
    try {
      const res = await fetch("/api/cleaning/chat/thread", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        if (json?.code === "expired" || json?.code === "invalid") setFatal(true);
        throw new Error(json?.error || "Couldn't load messages.");
      }
      setThread(json as ChatThread);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load messages.");
    }
  }, [token]);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [load]);

  const send = async (message: string): Promise<boolean> => {
    try {
      const res = await fetch("/api/cleaning/chat/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, message }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || "Your message couldn't be sent.");
      setThread((t) => (t ? { ...t, messages: [...t.messages, json.message] } : t));
      setError(null);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your message couldn't be sent.");
      return false;
    }
  };

  return (
    // Full-height chat below the site header, like a messaging app.
    <section className="bg-navy-800 pt-20 lg:pt-24">
      <div className="max-w-lg mx-auto flex flex-col h-[calc(100dvh-5rem)] lg:h-[calc(100dvh-6rem)] sm:py-4 sm:px-4">
        <div className="flex flex-col flex-1 min-h-0 bg-white sm:rounded-2xl sm:border sm:border-pink-200 sm:shadow-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-pink-100">
            <h1 className="font-display font-bold text-lg text-gray-900">Messages with {hostName}</h1>
            <p className="text-xs text-gray-500">
              {propertyName} · {when}
            </p>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4 bg-navy-800" aria-live="polite">
            {thread ? (
              <ChatMessages
                thread={thread}
                viewer="cleaner"
                emptyText={`No messages yet. Send ${hostFirst} a message below.`}
              />
            ) : !error ? (
              <div className="flex justify-center py-10 text-gray-500">
                <Loader2 size={18} className="animate-spin" />
              </div>
            ) : null}
            {error && (
              <p className="mt-3 flex items-start gap-1.5 text-sm text-red-700">
                <AlertTriangle size={15} className="shrink-0 mt-0.5" /> {error}
              </p>
            )}
          </div>

          {!fatal && (
            <div className="border-t border-pink-100 px-4 py-3 bg-white">
              <ChatComposer onSend={send} placeholder={`Reply to ${hostFirst} as ${cleanerName}…`} />
              <p className="mt-2 text-[11px] text-gray-400">
                {hostFirst} gets an email when you reply.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
