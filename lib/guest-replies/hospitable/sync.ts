// Server-only: brings a Hospitable reservation's conversation into the
// guest_* tables, then lets the AI deal with new guest messages.
//
// Called by the webhook (/api/hospitable/webhook, on message.created) and
// by the admin page's "Sync now". The webhook's payload is only a hint:
// everything is read back from the API, so a forged webhook can't plant
// messages.

import { todayISO, addDays } from "@/lib/cleaning/dates";
import { notifyGuestNeedsHost } from "@/lib/email/notices";
import { SITE_ORIGIN } from "@/lib/site";
import {
  HospitableRateLimitError,
  getMessages,
  getReservation,
  isGuestMessage,
  listReservations,
  messageKey,
  reservationPropertyId,
  sendMessage,
  type HospitableReservation,
} from "./api";
import { decideReply } from "./ai";
import * as store from "./store";

// The AI only answers recent guest messages: not history from before the
// property was linked, or older than Hospitable's own 12-hour webhook window.
const ANSWER_WINDOW_MS = 12 * 60 * 60 * 1000;

const dateOnly = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null);

function guestFirstName(r: HospitableReservation, fallback: string): string {
  return (r.guest?.first_name ?? "").trim().split(/\s+/)[0] || fallback;
}

export type SyncResult = { skipped?: "not_linked" | "not_subscribed"; messages: number; action?: string };

export async function syncReservation(reservationId: string, known?: HospitableReservation): Promise<SyncResult> {
  const reservation = known ?? (await getReservation(reservationId));
  const hospitablePropertyId = reservationPropertyId(reservation);
  const link = hospitablePropertyId ? await store.linkFor(hospitablePropertyId) : null;
  if (!link) return { skipped: "not_linked", messages: 0 };
  // Once the owner stops paying, nothing is stored, drafted or sent for the
  // property; it waits in /admin/hospitable's "To unlink" list.
  if (link.needs_unlink_at || !(await store.ownerIsSubscribed(link.user_id))) {
    return { skipped: "not_subscribed", messages: 0 };
  }

  const messages = await getMessages(reservation.id);
  const guestSender = messages.find(isGuestMessage)?.sender?.first_name ?? "";
  const lastMessageAt = messages.reduce<string | null>((max, m) => (!max || m.created_at > max ? m.created_at : max), null);

  await store.upsertConversation({
    id: reservation.id,
    user_id: link.user_id,
    property_id: link.property_id,
    hospitable_property_id: link.hospitable_property_id,
    guest_name: guestFirstName(reservation, guestSender).slice(0, 200),
    check_in: dateOnly(reservation.arrival_date ?? reservation.check_in),
    check_out: dateOnly(reservation.departure_date ?? reservation.check_out),
    last_message_at: lastMessageAt ?? reservation.last_message_at ?? null,
  });

  // Messages sent from here are already stored (with who sent them).
  const ours = await store.sentReferenceIds(reservation.id);
  await store.insertMessages(
    messages
      .filter((m) => (m.body ?? "").trim() && !(m.sent_reference_id && ours.has(m.sent_reference_id)))
      .map((m) => ({
        id: messageKey(m),
        conversation_id: reservation.id,
        user_id: link.user_id,
        sender: isGuestMessage(m) ? "guest" : "host",
        body: (m.body ?? "").slice(0, 20000),
        sent_at: m.created_at,
        sent_reference_id: m.sent_reference_id ?? null,
        test_mode: false,
      }))
  );

  const action = await answerNewGuestMessages(reservation.id, link);
  return { messages: messages.length, action };
}

// Has the AI handle the conversation's newest guest messages, once.
async function answerNewGuestMessages(conversationId: string, link: store.LinkRow): Promise<string> {
  const conversation = await store.getConversation(conversationId);
  if (!conversation) return "missing";
  const recent = await store.recentMessages(conversationId);
  const last = recent[recent.length - 1];
  // Nothing new from the guest, or the host has already answered.
  if (!last || last.sender !== "guest") return "nothing_new";
  if (conversation.handled_through && last.sent_at <= conversation.handled_through) return "already_handled";
  const cutoff = Math.max(Date.now() - ANSWER_WINDOW_MS, Date.parse(link.linked_at));
  if (Date.parse(last.sent_at) < cutoff) return "too_old";

  const settings = await store.loadSettings(link.user_id, link.property_id);
  // Auto-reply off: the host answers everything themselves.
  if (!settings.autoReply) return "auto_reply_off";
  if (!(await store.claimConversation(conversationId, last.sent_at))) return "already_handled";

  try {
    const [houseInfo, name] = await Promise.all([
      store.loadHouseInfo(link.user_id, link.property_id),
      store.propertyName(link.user_id, link.property_id),
    ]);
    const decision = await decideReply({
      propertyName: name,
      houseInfo,
      settings,
      guestName: conversation.guest_name,
      checkIn: conversation.check_in,
      checkOut: conversation.check_out,
      messages: recent.map((m) => ({ sender: m.sender, body: m.body, sentAt: m.sent_at })),
    });

    await store.addUnanswered(
      decision.unanswered.map((question) => ({
        user_id: link.user_id,
        property_id: link.property_id,
        conversation_id: conversationId,
        guest_name: conversation.guest_name,
        question,
      }))
    );

    if (decision.kind === "flag") {
      // "Needs you": the AI leaves it for the host.
      await store.updateConversation(conversationId, link.user_id, {
        flag_reason: decision.reason,
        flag_summary: decision.summary,
      });
      // And an email, so the host knows without opening the dashboard.
      // Once per guest message; a failed email doesn't undo the flag.
      await notifyGuestNeedsHost(
        link.user_id,
        {
          conversationId,
          messageAt: last.sent_at,
          guestName: conversation.guest_name,
          propertyId: link.property_id,
          propertyName: name,
          reason: decision.reason,
          summary: decision.summary,
          message: last.body,
        },
        process.env.SITE_URL || SITE_ORIGIN
      ).catch((err) => console.error(`Guest flag email for ${conversationId} failed:`, err));
      return "flagged";
    }
    if (!decision.reply) return "no_reply_needed";
    if (settings.approveFirst) {
      await saveDraft(conversationId, link.user_id, decision.reply);
      return "drafted";
    }
    try {
      await sendAndRecord(conversationId, link.user_id, decision.reply, "ai");
      return "sent";
    } catch (err) {
      // Over Hospitable's sending limit: leave it as a draft for the host.
      if (err instanceof HospitableRateLimitError) {
        await saveDraft(conversationId, link.user_id, decision.reply);
        return "drafted_rate_limited";
      }
      throw err;
    }
  } catch (err) {
    // Let the next webhook or sync try again.
    await store.updateConversation(conversationId, link.user_id, { handled_through: conversation.handled_through });
    throw err;
  }
}

function saveDraft(conversationId: string, userId: string, text: string) {
  return store.updateConversation(conversationId, userId, {
    draft_text: text,
    draft_created_at: new Date().toISOString(),
  });
}

// Sends through Hospitable (or, with sending off, only records it) and
// stores the message as the host's or the AI's.
export async function sendAndRecord(
  conversationId: string,
  userId: string,
  text: string,
  sender: "host" | "ai"
): Promise<void> {
  const { sentReferenceId, testMode } = await sendMessage(conversationId, text);
  const now = new Date().toISOString();
  await store.insertMessages([
    {
      id: `sent:${sentReferenceId}`.slice(0, 200),
      conversation_id: conversationId,
      user_id: userId,
      sender,
      body: text,
      sent_at: now,
      sent_reference_id: sentReferenceId,
      test_mode: testMode,
    },
  ]);
  await store.updateConversation(conversationId, userId, { last_message_at: now, handled_through: now });
}

// Every linked property's reservations with messages in the last 30 days
// (check-ins from 60 days ago to a year ahead). For the admin page.
export async function syncAll(): Promise<{ reservations: number; skipped: number; errors: number }> {
  const links = await store.listLinks();
  if (links.length === 0) return { reservations: 0, skipped: 0, errors: 0 };
  const today = todayISO();
  const reservations = await listReservations(
    links.map((l) => l.hospitable_property_id),
    addDays(today, -60),
    addDays(today, 365)
  );
  const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
  let synced = 0;
  let skipped = 0;
  let errors = 0;
  for (const r of reservations) {
    if (!r.last_message_at || Date.parse(r.last_message_at) < since) {
      skipped++;
      continue;
    }
    try {
      await syncReservation(r.id, r);
      synced++;
    } catch (err) {
      errors++;
      console.error(`Hospitable: syncing reservation ${r.id} failed:`, err);
    }
  }
  return { reservations: synced, skipped, errors };
}
