import type { GuestRepliesSource } from "./source";
import type { GuestRepliesInbox } from "./types";

// The real inbox: guest conversations from Hospitable, synced on the
// server (webhooks) and read through /api/guest-replies. Sends and other
// changes go through /api/guest-replies/action, which holds the
// Hospitable token. New guest messages show up by re-reading the inbox
// every 30 seconds while the dashboard is open and visible.

const POLL_MS = 30_000;
const listeners = new Set<() => void>();
let timer: number | null = null;

const notify = () => listeners.forEach((l) => l());

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error || `Something went wrong (${res.status}). Please try again.`);
  return json as T;
}

async function act(body: Record<string, unknown>): Promise<void> {
  await call("/api/guest-replies/action", { method: "POST", body: JSON.stringify(body) });
  notify();
}

export const hospitableGuestRepliesSource: GuestRepliesSource = {
  async load(properties) {
    const inbox = await call<GuestRepliesInbox>("/api/guest-replies");
    const linked = new Set(inbox.linkedPropertyIds);
    const disconnected = new Set(inbox.disconnectedPropertyIds ?? []);
    const ids = new Set(properties.map((p) => p.id));
    return {
      properties,
      connections: Object.fromEntries(
        properties.map((p) => [p.id, linked.has(p.id) ? "connected" : disconnected.has(p.id) ? "disconnected" : "not_connected"])
      ),
      conversations: inbox.conversations.filter((c) => ids.has(c.propertyId)),
      unanswered: inbox.unanswered.filter((q) => ids.has(q.propertyId)),
      stats: inbox.stats,
      testMode: inbox.testMode,
      available: inbox.available !== false,
    };
  },

  sendReply: (conversationId, text) => act({ action: "reply", conversationId, text }),
  sendDraft: (conversationId, text) => act({ action: "send_draft", conversationId, text }),
  discardDraft: (conversationId) => act({ action: "discard_draft", conversationId }),
  markRead: (conversationId) => act({ action: "mark_read", conversationId }),
  resolveFlag: (conversationId) => act({ action: "resolve_flag", conversationId }),
  dismissUnanswered: (questionId) => act({ action: "dismiss_unanswered", questionId }),

  subscribe(listener) {
    listeners.add(listener);
    if (timer === null) {
      timer = window.setInterval(() => {
        if (document.visibilityState === "visible") notify();
      }, POLL_MS);
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
  },
};
