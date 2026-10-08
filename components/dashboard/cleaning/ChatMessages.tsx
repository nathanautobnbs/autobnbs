"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Send, X } from "lucide-react";
import type { ChatThread } from "@/lib/cleaning/types";
import { formatDateTime } from "@/lib/cleaning/dates";

// The conversation, used by both the host's chat panel and the cleaner's
// chat page. The viewer's own messages sit on the right, like any chat app.
// Confirm/decline responses are shown first as cards, then messages oldest
// to newest, and the list keeps itself scrolled to the newest.
export function ChatMessages({
  thread,
  viewer,
  emptyText,
}: {
  thread: ChatThread;
  viewer: "host" | "cleaner";
  emptyText: string;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  const count = thread.messages.length + thread.responses.length;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [count]);

  return (
    <div className="space-y-3">
      {thread.responses.map((r) => (
        <div
          key={`${r.action}-${r.respondedAt}`}
          className={`mx-auto max-w-[90%] rounded-xl border px-3.5 py-2.5 text-center text-xs ${
            r.action === "confirm"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          }`}
        >
          <p className="font-semibold inline-flex items-center gap-1">
            {r.action === "confirm" ? <Check size={12} /> : <X size={12} />}
            {r.cleanerName} {r.action === "confirm" ? "confirmed they'll be there" : "can't make it"}
          </p>
          {r.message && <p className="mt-1 whitespace-pre-line">{r.message}</p>}
          <p className="mt-1 opacity-70">{formatDateTime(r.respondedAt)}</p>
        </div>
      ))}

      {count === 0 && <p className="text-center text-sm text-gray-500 py-8">{emptyText}</p>}

      {thread.messages.map((m) => {
        const mine = m.sender === viewer;
        return (
          <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-line break-words ${
                mine ? "bg-gray-900 text-white rounded-br-md" : "bg-gold-600 text-gray-900 rounded-bl-md"
              }`}
            >
              {m.message}
            </div>
            <p className="mt-1 px-1 text-[11px] text-gray-500">
              {mine ? "You" : m.name} · {formatDateTime(m.sentAt)}
            </p>
          </div>
        );
      })}
      <div ref={endRef} />
    </div>
  );
}

// Text box with Send. Enter sends; Shift+Enter adds a new line.
export function ChatComposer({
  onSend,
  placeholder,
  autoFocus,
}: {
  onSend: (message: string) => Promise<boolean>;
  placeholder: string;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  const send = async () => {
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    // Keep the text if sending failed, so nothing is lost.
    if (await onSend(message)) setText("");
    setSending(false);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      className="flex items-end gap-2"
    >
      <label className="sr-only" htmlFor="chat-message">
        Message
      </label>
      <textarea
        id="chat-message"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            send();
          }
        }}
        rows={1}
        maxLength={2000}
        autoFocus={autoFocus}
        placeholder={placeholder}
        className="flex-1 max-h-32 min-h-[44px] rounded-2xl border border-pink-200 px-4 py-2.5 text-sm text-gray-900 bg-white resize-none focus:outline-none focus:ring-2 focus:ring-gray-900/20 [field-sizing:content]"
      />
      <button
        type="submit"
        disabled={!text.trim() || sending}
        className="shrink-0 inline-flex items-center gap-1.5 h-11 px-4 rounded-full bg-gray-900 text-white font-display font-semibold text-sm hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
        Send
      </button>
    </form>
  );
}
