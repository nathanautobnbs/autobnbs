import { NextResponse } from "next/server";
import { isSupabaseConfigured, supabaseRest } from "@/lib/cleaning/supabase";
import type { ConversationRow, MessageRow } from "@/lib/guest-replies/hospitable/store";
import { inList } from "@/lib/guest-replies/hospitable/store";
import { isSendingEnabled } from "@/lib/guest-replies/hospitable/api";
import { guestRepliesAvailable } from "@/lib/guest-replies/availability";
import type { Conversation, GuestRepliesInbox, UnansweredQuestion } from "@/lib/guest-replies/types";
import { requireUser, type SignedInUser } from "@/lib/supabase/server";

export const runtime = "nodejs";

const CONVERSATION_LIMIT = 100;
const MESSAGE_LIMIT = 3000;

// The signed-in host's guest inbox: their linked properties and the
// conversations synced from Hospitable. Read as the host, so RLS returns
// only their own rows.
export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Accounts aren't set up yet (SUPABASE_SECRET_KEY missing)." }, { status: 503 });
  }
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const user = auth.user;

  try {
    const [links, rows, unanswered, aiMessages] = await Promise.all([
      read<{ property_id: string; needs_unlink_at: string | null; needs_unlink_reason: string | null }[]>(
        user,
        "hospitable_links?select=property_id,needs_unlink_at,needs_unlink_reason"
      ),
      read<ConversationRow[]>(
        user,
        `guest_conversations?select=*&order=last_message_at.desc.nullslast&limit=${CONVERSATION_LIMIT}`
      ),
      read<
        { id: string; property_id: string; conversation_id: string; guest_name: string; question: string; asked_at: string }[]
      >(user, "guest_unanswered?dismissed_at=is.null&select=*&order=asked_at.desc&limit=50"),
      read<{ conversation_id: string; sent_at: string }[]>(
        user,
        `guest_messages?sender=eq.ai&sent_at=gte.${new Date(Date.now() - 32 * 86400_000).toISOString()}&select=conversation_id,sent_at`
      ),
    ]);

    const messages = rows.length
      ? await read<MessageRow[]>(
          user,
          `guest_messages?conversation_id=${inList(rows.map((r) => r.id))}&select=*&order=sent_at.asc&limit=${MESSAGE_LIMIT}`
        )
      : [];
    const byConversation = new Map<string, MessageRow[]>();
    for (const m of messages) byConversation.set(m.conversation_id, [...(byConversation.get(m.conversation_id) ?? []), m]);

    const conversations: Conversation[] = rows.map((r) => {
      const thread = byConversation.get(r.id) ?? [];
      return {
        id: r.id,
        propertyId: r.property_id,
        guestName: r.guest_name || "Guest",
        checkIn: r.check_in ?? "",
        checkOut: r.check_out ?? "",
        messages: thread.map((m) => ({
          id: m.id,
          sender: m.sender,
          text: m.body,
          sentAt: m.sent_at,
          ...(m.test_mode ? { testMode: true } : {}),
        })),
        draft: r.draft_text
          ? { id: `draft-${r.id}`, text: r.draft_text, createdAt: r.draft_created_at ?? r.last_message_at ?? "" }
          : null,
        flag: r.flag_reason ? { reason: r.flag_reason, summary: r.flag_summary ?? "" } : null,
        unread: thread.filter((m) => m.sender === "guest" && (!r.last_read_at || m.sent_at > r.last_read_at)).length,
      };
    });

    const inbox: GuestRepliesInbox = {
      // A link waiting to be unlinked gets no replies, so it isn't "connected".
      linkedPropertyIds: links.filter((l) => !l.needs_unlink_at).map((l) => l.property_id),
      disconnectedPropertyIds: links.filter((l) => l.needs_unlink_reason === "host").map((l) => l.property_id),
      conversations,
      unanswered: unanswered.map(
        (q): UnansweredQuestion => ({
          id: q.id,
          propertyId: q.property_id,
          conversationId: q.conversation_id,
          guestName: q.guest_name || "Guest",
          question: q.question,
          askedAt: q.asked_at,
        })
      ),
      stats: stats(aiMessages, messages),
      testMode: !isSendingEnabled(),
      available: await guestRepliesAvailable(),
    };
    return NextResponse.json(inbox);
  } catch (err) {
    console.error("Guest replies: loading the inbox failed:", err);
    return NextResponse.json({ error: "Couldn't load guest messages. Please try again." }, { status: 502 });
  }
}

async function read<T>(user: SignedInUser, path: string): Promise<T> {
  return (await (await supabaseRest(path, { method: "GET" }, user)).json()) as T;
}

const nzMonth = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland", year: "numeric", month: "2-digit" }).format(d);

// AI replies this month (New Zealand time), and how long they took after
// the guest's message (from the conversations loaded).
function stats(aiMessages: { conversation_id: string; sent_at: string }[], messages: MessageRow[]) {
  const month = nzMonth(new Date());
  const thisMonth = aiMessages.filter((m) => nzMonth(new Date(m.sent_at)) === month);
  const gaps: number[] = [];
  // The guest message each AI reply answered: the latest one since the
  // last reply in that conversation.
  const lastGuest = new Map<string, string>();
  for (const m of messages) {
    if (m.sender === "guest") {
      lastGuest.set(m.conversation_id, m.sent_at);
      continue;
    }
    const asked = lastGuest.get(m.conversation_id);
    if (m.sender === "ai" && asked && nzMonth(new Date(m.sent_at)) === month) {
      gaps.push((Date.parse(m.sent_at) - Date.parse(asked)) / 1000);
    }
    lastGuest.delete(m.conversation_id);
  }
  return {
    questionsAnsweredThisMonth: thisMonth.length,
    averageReplySeconds: gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : 0,
  };
}
