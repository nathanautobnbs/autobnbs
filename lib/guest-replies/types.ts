import type { ISODate } from "@/lib/cleaning/types";

// The bits of a Cleaning Scheduler property this tool needs.
export type PropertyRef = { id: string; name: string };

// Whether AutoBNBs can read and send the property's Airbnb messages:
// through Hospitable, once CO_HOST_EMAIL (lib/legal.ts) is a co-host on
// the listing with messaging access.
// "disconnected": the host pressed Disconnect; we're leaving the co-host role.
export type ConnectionStatus = "connected" | "not_connected" | "disconnected";

export type MessageSender = "guest" | "host" | "ai";

export type GuestMessage = {
  id: string;
  sender: MessageSender;
  text: string;
  sentAt: string; // ISO timestamp
  // Recorded while sending to Hospitable was off: the guest never got it.
  testMode?: boolean;
};

// A reply the AI wrote in "Approve first" mode, waiting for the host.
export type ReplyDraft = {
  id: string;
  text: string;
  createdAt: string; // ISO timestamp
};

export type FlagReason =
  | "complaint"
  | "damage"
  | "refund"
  | "safety"
  | "lockout"
  | "early_check_in"
  | "late_checkout"
  | "not_in_house_info";

export const FLAG_LABELS: Record<FlagReason, string> = {
  complaint: "Complaint",
  damage: "Damage",
  refund: "Refund request",
  safety: "Safety",
  lockout: "Locked out",
  early_check_in: "Early check-in",
  late_checkout: "Late checkout",
  not_in_house_info: "Not in house info",
};

// Why the AI handed a conversation to the host instead of answering.
export type ConversationFlag = {
  reason: FlagReason;
  summary: string; // one line, e.g. "Asks to check in at 11am"
};

export type Conversation = {
  id: string;
  propertyId: string;
  guestName: string; // first name only, as Airbnb shares it
  checkIn: ISODate;
  checkOut: ISODate;
  messages: GuestMessage[]; // oldest first
  draft: ReplyDraft | null;
  flag: ConversationFlag | null; // null once the host marks it handled
  unread: number; // guest messages the host hasn't seen
};

// A guest question the AI couldn't answer from the house info.
export type UnansweredQuestion = {
  id: string;
  propertyId: string;
  conversationId: string;
  guestName: string;
  question: string;
  askedAt: string; // ISO timestamp
};

export type ReplyStats = {
  questionsAnsweredThisMonth: number;
  averageReplySeconds: number;
};

// Everything the inbox shows, loaded in one go.
export type GuestRepliesSnapshot = {
  // The properties covered: the ones passed in (the dummy source swaps in
  // sample ones when there are none).
  properties: PropertyRef[];
  connections: Record<string, ConnectionStatus>; // by property id
  conversations: Conversation[]; // most recent activity first
  unanswered: UnansweredQuestion[];
  stats: ReplyStats;
  // Replies are only recorded, not sent to guests (HOSPITABLE_SEND_MESSAGES off).
  testMode?: boolean;
  // False while the Hospitable API isn't usable (HOSPITABLE_ENABLED=false, or
  // e.g. "Subscription not active"): the tool shows as Coming soon.
  available?: boolean;
};

// What /api/guest-replies returns: the host's Hospitable-linked
// properties and their conversations. The Hospitable source turns it into
// a snapshot over the host's scheduler properties.
export type GuestRepliesInbox = {
  linkedPropertyIds: string[];
  // Disconnected by the host, waiting for us to leave the co-host role.
  disconnectedPropertyIds?: string[];
  conversations: Conversation[];
  unanswered: UnansweredQuestion[];
  stats: ReplyStats;
  testMode: boolean;
  available?: boolean;
};

// The admin page's data (/api/admin/hospitable).
export type AdminHospitableData = {
  // Whether replies really reach guests (HOSPITABLE_SEND_MESSAGES).
  sendingEnabled: boolean;
  hospitableProperties: { id: string; name: string; address: string }[];
  hosts: { id: string; name: string; email: string; properties: { id: string; name: string }[] }[];
  links: { hospitable_property_id: string; hospitable_name: string; user_id: string; property_id: string; linked_at: string }[];
  // Linked properties whose owner's subscription has ended: remove us as
  // co-host on Airbnb, then unlink. Oldest first.
  toUnlink: {
    hospitablePropertyId: string;
    hospitableName: string;
    hostEmail: string;
    hostName: string;
    propertyName: string;
    status: string;
    since: string | null; // when it was marked
    // "host": the host pressed Disconnect, whatever their subscription.
    reason: "ended" | "host" | null;
  }[];
};

// The guide the AI answers guests from. One per property; every field is
// free text so hosts can write it however suits them.
export type HouseInfo = {
  propertyId: string;
  wifiName: string;
  wifiPassword: string;
  checkInTime: string; // "HH:MM", or "" if not set
  checkInSteps: string;
  checkOutTime: string;
  checkOutSteps: string;
  parking: string;
  houseRules: string;
  appliances: string; // appliances and heating
  rubbish: string; // rubbish and recycling
  emergencyContacts: string;
  localTips: string;
  otherNotes: string;
  updatedAt: string | null; // ISO timestamp
};

export type HouseInfoTextField = Exclude<keyof HouseInfo, "propertyId" | "updatedAt" | "checkInTime" | "checkOutTime">;

export type Tone = "friendly" | "professional";

export type AISettings = {
  propertyId: string;
  autoReply: boolean;
  approveFirst: boolean; // AI drafts, the host sends (or edits) each reply
  tone: Tone;
  // While quiet hours are on, the host isn't alerted about flagged
  // conversations; the AI keeps answering what it can.
  quietHours: { enabled: boolean; from: string; to: string }; // "HH:MM"
};

export const emptyHouseInfo = (propertyId: string): HouseInfo => ({
  propertyId,
  wifiName: "",
  wifiPassword: "",
  checkInTime: "",
  checkInSteps: "",
  checkOutTime: "",
  checkOutSteps: "",
  parking: "",
  houseRules: "",
  appliances: "",
  rubbish: "",
  emergencyContacts: "",
  localTips: "",
  otherNotes: "",
  updatedAt: null,
});

export const defaultSettings = (propertyId: string): AISettings => ({
  propertyId,
  autoReply: true,
  approveFirst: false,
  tone: "friendly",
  quietHours: { enabled: false, from: "22:00", to: "07:00" },
});
