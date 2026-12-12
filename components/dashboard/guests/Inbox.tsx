"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Check, Copy, Inbox as InboxIcon, Pencil, Send, Sparkles, Trash2 } from "lucide-react";
import { daysBetween, formatDate, formatDateTime, formatTime, todayISO } from "@/lib/cleaning/dates";
import type { ISODate } from "@/lib/cleaning/types";
import { guestRepliesSource } from "@/lib/guest-replies/source";
import { FLAG_LABELS, type Conversation, type GuestMessage, type PropertyRef } from "@/lib/guest-replies/types";
import { ChatComposer } from "../cleaning/ChatMessages";
import { smallButton } from "../cleaning/ui";
import { useGuestReplies } from "./GuestRepliesContext";
import { useOptionalPropertySelection } from "../PropertyContext";
import Overlay from "../Overlay";

type Tab = "all" | "needs";

const shortDate = (iso: ISODate) => formatDate(iso).replace(/ \d{4}$/, "");
export const stayDates = (c: Conversation) => `${shortDate(c.checkIn)} – ${shortDate(c.checkOut)}`;

function localISO(timestamp: string): ISODate {
  const d = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// "2:14 pm" today, "Yesterday", otherwise "Sat 17 Oct".
function listTime(timestamp: string): string {
  const day = localISO(timestamp);
  const ago = daysBetween(day, todayISO());
  if (ago === 0) {
    const d = new Date(timestamp);
    return formatTime(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);
  }
  return ago === 1 ? "Yesterday" : shortDate(day);
}

function stayStatus(c: Conversation): string {
  const today = todayISO();
  if (c.checkOut < today) return "Checked out";
  if (c.checkIn <= today) return "Staying now";
  const days = daysBetween(today, c.checkIn);
  return days === 1 ? "Arrives tomorrow" : `Arrives in ${days} days`;
}

export function AITag({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-0.5 bg-gold-600 text-gray-900 font-display font-bold text-[9px] uppercase tracking-wide px-1.5 py-0.5 rounded ${className}`}
    >
      <Sparkles size={9} /> AI
    </span>
  );
}

export default function Inbox() {
  const { snapshot } = useGuestReplies();
  // The property switcher: one property's guests, or everyone's (each
  // labelled with its property).
  const selectedId = useOptionalPropertySelection()?.selectedId ?? null;
  const [tab, setTab] = useState<Tab>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const desktop = useIsDesktop();

  // Escape closes a full-screen conversation.
  useEffect(() => {
    if (!openId || desktop) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenId(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openId, desktop]);

  if (!snapshot) return null;
  const names: Record<string, string> = Object.fromEntries(snapshot.properties.map((p) => [p.id, p.name]));
  const scoped = snapshot.conversations.filter((c) => !selectedId || c.propertyId === selectedId);
  const list = scoped.filter((c) => tab === "all" || c.flag);
  const needsYouUnread = scoped.filter((c) => c.flag).reduce((n, c) => n + c.unread, 0);
  const open = snapshot.conversations.find((c) => c.id === openId) ?? null;
  const chat = open && (
    <ChatView
      key={open.id}
      conversation={open}
      property={{ id: open.propertyId, name: names[open.propertyId] ?? "Property" }}
      onBack={() => setOpenId(null)}
    />
  );

  return (
    <>
    {/* Phones and tablets: an open conversation fills the screen. */}
    {open && !desktop && (
      <Overlay>
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Conversation with ${open.guestName}`}
          className="fixed inset-x-0 top-0 h-dvh z-50 bg-white flex flex-col"
        >
          {chat}
        </div>
      </Overlay>
    )}
    <div className="glass-card rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] lg:min-h-[560px]">
      {/* Conversation list */}
      <div className="border-pink-200 lg:border-r flex flex-col min-w-0">
        <div className="p-3 border-b border-pink-200">
          <div className="inline-flex w-full rounded-full bg-gray-900/8 p-1">
            {(
              [
                ["all", "All"],
                ["needs", "Needs you"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                aria-pressed={tab === id}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-display font-semibold transition-colors ${
                  tab === id ? "bg-gray-900 text-white" : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {label}
                {id === "needs" && needsYouUnread > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {needsYouUnread}
                    <span className="sr-only"> unread</span>
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
        {list.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-sm text-gray-500">
            <Check size={22} className="mb-2 text-gray-400" />
            {tab === "needs" ? "Nothing needs you right now. The AI has it handled." : "No guest conversations yet."}
          </div>
        ) : (
          <ul className="flex-1 lg:overflow-y-auto lg:max-h-[640px] divide-y divide-pink-100">
            {list.map((c) => (
              <li key={c.id}>
                <ConversationItem
                  conversation={c}
                  propertyName={names[c.propertyId] ?? "Property"}
                  active={c.id === openId}
                  onOpen={() => setOpenId(c.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Chat */}
      <div className="hidden lg:flex flex-col min-w-0">
        {open && desktop ? (
          chat
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-sm text-gray-500">
            <InboxIcon size={26} className="mb-2 text-gray-400" />
            Pick a conversation to read it and reply.
          </div>
        )}
      </div>
    </div>
    </>
  );
}

// True from Tailwind's lg breakpoint (1024px) up, where the chat sits
// beside the list instead of filling the screen.
function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(true);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const update = () => setDesktop(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return desktop;
}

function ConversationItem({
  conversation: c,
  propertyName,
  active,
  onOpen,
}: {
  conversation: Conversation;
  propertyName: string;
  active: boolean;
  onOpen: () => void;
}) {
  const last = c.messages[c.messages.length - 1] as GuestMessage | undefined;
  const preview = c.draft ? `Draft: ${c.draft.text}` : last?.text ?? "";
  return (
    <button
      onClick={onOpen}
      className={`w-full text-left px-4 py-3 transition-colors ${active ? "bg-gold-600/50" : "hover:bg-navy-800"}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className={`font-display text-sm text-gray-900 truncate ${c.unread ? "font-bold" : "font-semibold"}`}>
          {c.guestName}
        </span>
        <span className={`text-[11px] shrink-0 ${c.unread ? "text-red-700 font-semibold" : "text-gray-400"}`}>
          {last && listTime(last.sentAt)}
        </span>
      </div>
      <p className="text-[11px] text-gray-500 truncate">
        {propertyName} · {stayDates(c)}
      </p>
      <div className="flex items-center gap-2 mt-1">
        <p className={`flex-1 text-xs truncate ${c.unread ? "text-gray-900 font-medium" : "text-gray-500"}`}>
          {last?.sender === "ai" && !c.draft && <AITag className="mr-1 align-middle" />}
          {last?.sender === "host" && !c.draft && "You: "}
          {preview}
        </p>
        {c.unread > 0 && (
          <span className="shrink-0 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
            {c.unread}
          </span>
        )}
      </div>
      {(c.flag || c.draft) && (
        <div className="flex flex-wrap gap-1 mt-1.5">
          {c.flag && (
            <span className="inline-flex items-center gap-1 bg-red-50 border border-red-200 text-red-800 text-[10px] font-semibold px-1.5 py-0.5 rounded">
              <AlertTriangle size={10} /> {FLAG_LABELS[c.flag.reason]}
            </span>
          )}
          {c.draft && (
            <span className="inline-flex items-center gap-1 bg-gold-600 text-gray-900 text-[10px] font-semibold px-1.5 py-0.5 rounded">
              <Pencil size={10} /> Draft to approve
            </span>
          )}
        </div>
      )}
    </button>
  );
}

function ChatView({
  conversation: c,
  property,
  onBack,
}: {
  conversation: Conversation;
  property: PropertyRef;
  onBack: () => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  // Reading it marks the guest's messages read, but only while the tab is
  // actually visible (like the cleaner chat).
  useEffect(() => {
    const read = () => {
      if (!document.hidden && c.unread > 0) guestRepliesSource.markRead(c.id);
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [c.id, c.unread]);

  // Keep the newest message in view (scrolling the box, not the page).
  const count = c.messages.length + (c.draft ? 1 : 0);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count]);

  const run = async (action: () => Promise<void>) => {
    try {
      await action();
      setError(null);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send.");
      return false;
    }
  };

  return (
    <>
      <div className="flex items-center gap-3 px-4 py-3 border-b border-pink-200">
        <button
          onClick={onBack}
          className="lg:hidden w-11 h-11 -ml-3 -mr-1 shrink-0 flex items-center justify-center rounded-full text-gray-600 hover:bg-gold-600"
          aria-label="Back to conversations"
        >
          <ArrowLeft size={18} />
        </button>
        <div className="w-9 h-9 rounded-full bg-gold-600 flex items-center justify-center font-display font-bold text-gray-900 shrink-0">
          {c.guestName.charAt(0)}
        </div>
        <div className="min-w-0">
          <p className="font-display font-bold text-gray-900 leading-tight">{c.guestName}</p>
          <p className="text-xs text-gray-500 lg:truncate">
            {property.name} · {stayDates(c)} · {stayStatus(c)}
          </p>
        </div>
      </div>

      {c.flag && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 px-4 py-2.5 bg-red-50 border-b border-red-200 text-sm text-red-900">
          <p className="flex-1 flex items-start gap-2">
            <AlertTriangle size={15} className="shrink-0 mt-0.5" />
            <span>
              <strong>{FLAG_LABELS[c.flag.reason]}:</strong> {c.flag.summary}. The AI has left this one for you.
            </span>
          </p>
          <button
            onClick={() => run(() => guestRepliesSource.resolveFlag(c.id))}
            className={`${smallButton} bg-white border border-red-200 text-red-900 hover:bg-red-100 self-start sm:self-auto`}
          >
            <Check size={13} /> Mark as handled
          </button>
        </div>
      )}

      <div ref={scroller} className="flex-1 overflow-y-auto lg:max-h-[460px] px-4 py-4 space-y-3 bg-navy-800/50">
        {c.messages.map((m) => (
          <Bubble key={m.id} message={m} guestName={c.guestName} />
        ))}
        {c.draft && <DraftCard conversation={c} run={run} />}
      </div>

      <div className="px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:pb-3 border-t border-pink-200">
        {error && <p className="text-xs text-red-700 mb-2">{error}</p>}
        <ChatComposer
          onSend={(text) => run(() => guestRepliesSource.sendReply(c.id, text))}
          placeholder={`Reply to ${c.guestName}…`}
        />
      </div>
    </>
  );
}

function Bubble({ message: m, guestName }: { message: GuestMessage; guestName: string }) {
  const mine = m.sender !== "guest";
  return (
    <div className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-line break-words ${
          mine ? "bg-gray-900 text-white rounded-br-md" : "bg-white border border-pink-200 text-gray-900 rounded-bl-md"
        }`}
      >
        {m.text}
      </div>
      <p className="mt-1 px-1 text-[11px] text-gray-500 inline-flex items-center gap-1.5">
        {m.sender === "ai" && <AITag />}
        {m.sender === "guest" ? guestName : m.sender === "ai" ? "Sent by AI" : "You"} · {formatDateTime(m.sentAt)}
        {m.testMode && <span className="text-amber-700 font-medium">· Test mode, not sent to the guest</span>}
      </p>
    </div>
  );
}

function DraftCard({
  conversation: c,
  run,
}: {
  conversation: Conversation;
  run: (action: () => Promise<void>) => Promise<boolean>;
}) {
  const draft = c.draft!;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(draft.text);
  const [busy, setBusy] = useState(false);

  const act = async (action: () => Promise<void>) => {
    setBusy(true);
    await run(action);
    setBusy(false);
  };

  return (
    <div className="flex flex-col items-end">
      <div className="w-full max-w-[85%] rounded-2xl rounded-br-md border-2 border-dashed border-pink-300 bg-white p-3">
        <p className="flex items-center gap-1.5 text-[11px] font-display font-semibold text-gray-500 mb-1.5">
          <AITag /> Draft reply, waiting for your approval
        </p>
        {editing ? (
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            autoFocus
            className="w-full rounded-xl border border-pink-200 px-3 py-2 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-gray-900/20"
          />
        ) : (
          <p className="text-sm text-gray-900 whitespace-pre-line">{text}</p>
        )}
        <div className="flex flex-wrap justify-end gap-1.5 mt-2.5">
          <button
            onClick={() => act(() => guestRepliesSource.discardDraft(c.id))}
            disabled={busy}
            className={`${smallButton} text-gray-600 hover:bg-red-50 hover:text-red-700`}
          >
            <Trash2 size={13} /> Discard
          </button>
          {editing ? (
            <button
              onClick={() => {
                setText(draft.text);
                setEditing(false);
              }}
              disabled={busy}
              className={`${smallButton} bg-gray-900/8 text-gray-900 hover:bg-gray-900/15`}
            >
              Undo edits
            </button>
          ) : (
            <button onClick={() => setEditing(true)} disabled={busy} className={`${smallButton} bg-gray-900/8 text-gray-900 hover:bg-gray-900/15`}>
              <Pencil size={13} /> Edit
            </button>
          )}
          <CopyButton text={text.trim()} className={`${smallButton} bg-gray-900/8 text-gray-900 hover:bg-gray-900/15`} />
          <button
            onClick={() => act(() => guestRepliesSource.sendDraft(c.id, text.trim()))}
            disabled={busy || !text.trim()}
            className={`${smallButton} bg-gray-900 text-white hover:bg-gray-800`}
          >
            <Send size={13} /> Send
          </button>
        </div>
      </div>
    </div>
  );
}

// Copies a draft to paste into Airbnb (useful while sending is in test mode).
function CopyButton({ text, className }: { text: string; className: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      disabled={!text}
      className={className}
      onClick={() =>
        navigator.clipboard
          .writeText(text)
          .then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          })
          .catch(() => {})
      }
    >
      {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}
    </button>
  );
}
