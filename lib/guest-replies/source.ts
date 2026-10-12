import { dummyGuestRepliesSource } from "./dummy";
import type { GuestRepliesSnapshot, PropertyRef } from "./types";

// Everything the guest inbox reads or sends goes through this interface.
// To use Hospitable (which relays to Airbnb), add an implementation that
// calls server routes holding the Hospitable token: properties for the
// connection states, reservations + messages for the conversations, and
// its send-message endpoint for replies. Then swap it in below; no
// component changes needed.
//
// House info and AI settings aren't here: they're the host's own data, kept
// in ./repository.
export interface GuestRepliesSource {
  // The host's properties come from the Cleaning Scheduler; the source says
  // which are connected and returns their guest conversations.
  load(properties: PropertyRef[]): Promise<GuestRepliesSnapshot>;
  // A reply the host typed.
  sendReply(conversationId: string, text: string): Promise<void>;
  // Sends the AI's draft, with the host's edits if any.
  sendDraft(conversationId: string, text: string): Promise<void>;
  discardDraft(conversationId: string): Promise<void>;
  markRead(conversationId: string): Promise<void>;
  // The host has dealt with it: drops it from "Needs you".
  resolveFlag(conversationId: string): Promise<void>;
  // The question's been answered in the house info (or isn't worth it).
  dismissUnanswered(questionId: string): Promise<void>;
  // Called whenever data changes (a new guest message, a send). Returns
  // an unsubscribe function.
  subscribe(listener: () => void): () => void;
}

export const guestRepliesSource: GuestRepliesSource = dummyGuestRepliesSource;
