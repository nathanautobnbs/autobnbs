import { addDays, todayISO } from "@/lib/cleaning/dates";
import type { GuestRepliesSource } from "./source";
import type {
  ConnectionStatus,
  Conversation,
  GuestMessage,
  GuestRepliesSnapshot,
  PropertyRef,
  UnansweredQuestion,
} from "./types";

// Demo data (NEXT_PUBLIC_GUEST_REPLIES_DEMO=true). The guests and messages are
// made up, spread over the host's own Cleaning Scheduler properties: every
// property but the last shows as connected (so the setup guide has
// something to show), and conversations are shared across the connected
// ones. With no properties yet, three sample ones are used instead.
// Sends and edits only change this in-memory copy, which resets on reload.

const SAMPLE_PROPERTIES: PropertyRef[] = [
  { id: "sample-1", name: "Paraparaumu Beach Bach" },
  { id: "sample-2", name: "Te Aro Studio Apartment" },
  { id: "sample-3", name: "Waikanae River Cottage" },
];

// Stats before anything is sent in this session.
const BASE_ANSWERED = 137;
const AVERAGE_REPLY_SECONDS = 74;

type State = {
  key: string;
  properties: PropertyRef[];
  connections: Record<string, ConnectionStatus>;
  conversations: Conversation[];
  unanswered: UnansweredQuestion[];
  sentThisSession: number;
};

let state: State | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

const uid = (prefix: string) => `${prefix}-${nextId++}`;
const minutesAgo = (now: number, minutes: number) => new Date(now - minutes * 60_000).toISOString();

function build(properties: PropertyRef[]): State {
  const props = properties.length > 0 ? properties : SAMPLE_PROPERTIES;
  const connections: Record<string, ConnectionStatus> = {};
  props.forEach((p, i) => (connections[p.id] = props.length >= 2 && i === props.length - 1 ? "not_connected" : "connected"));
  const connected = props.filter((p) => connections[p.id] === "connected");
  // Three "slots" of conversations, mapped onto the connected properties.
  const slot = (n: 0 | 1 | 2) => connected[n % connected.length].id;

  const now = Date.now();
  const today = todayISO();
  const at = (minutes: number) => minutesAgo(now, minutes);
  const msg = (sender: GuestMessage["sender"], minutes: number, text: string): GuestMessage => ({
    id: uid("m"),
    sender,
    text,
    sentAt: at(minutes),
  });

  const conversations: Conversation[] = [
    {
      id: "c-sophie",
      propertyId: slot(0),
      guestName: "Sophie",
      checkIn: addDays(today, -1),
      checkOut: addDays(today, 2),
      messages: [
        msg("guest", 1310, "Hi! We've just arrived, the place is gorgeous. What's the wifi password?"),
        msg("ai", 1309, "Welcome Sophie, so glad you like it! The wifi network is \"StayWifi\" and the password is on the card on the fridge: kiwi-sunset-24. Enjoy your stay!"),
        msg("guest", 95, "Thanks! How do we turn on the heat pump? Can't find the remote."),
        msg("ai", 94, "The heat pump remote lives in the top drawer of the TV unit. Press the green power button, then MODE until you see the sun symbol for heating. 21° is usually plenty!"),
        msg("guest", 80, "Found it, all toasty now 😊"),
      ],
      draft: null,
      flag: null,
      unread: 0,
    },
    {
      id: "c-liam",
      propertyId: slot(0),
      guestName: "Liam",
      checkIn: addDays(today, 3),
      checkOut: addDays(today, 6),
      messages: [
        msg("guest", 42, "Kia ora, our flight lands at 9am on the day. Any chance we could check in early, around 11?"),
        msg("ai", 41, "Kia ora Liam! I've passed your early check-in request on to your host, who'll get back to you shortly. Standard check-in is from 3pm."),
      ],
      draft: null,
      flag: { reason: "early_check_in", summary: "Wants to check in at 11am instead of 3pm" },
      unread: 1,
    },
    {
      id: "c-aroha",
      propertyId: slot(1),
      guestName: "Aroha",
      checkIn: addDays(today, -2),
      checkOut: addDays(today, 1),
      messages: [
        msg("guest", 230, "Hi, the shower only runs lukewarm, even after running it for 10 minutes."),
        msg("ai", 229, "Sorry about that, Aroha. I've let your host know straight away so they can sort it out."),
        msg("guest", 18, "Still lukewarm this morning unfortunately. It's pretty cold for the kids."),
      ],
      draft: null,
      flag: { reason: "complaint", summary: "Hot water not working, second message about it" },
      unread: 2,
    },
    {
      id: "c-mei",
      propertyId: slot(1),
      guestName: "Mei",
      checkIn: addDays(today, 6),
      checkOut: addDays(today, 9),
      messages: [
        msg("guest", 300, "Hello! We're driving an EV. Is there anywhere to charge it at or near the property?"),
        msg("ai", 299, "Great question, Mei. I'll check with your host and come back to you."),
      ],
      draft: null,
      flag: { reason: "not_in_house_info", summary: "Asks about EV charging nearby" },
      unread: 1,
    },
    {
      id: "c-priya",
      propertyId: slot(1),
      guestName: "Priya",
      checkIn: addDays(today, 1),
      checkOut: addDays(today, 4),
      messages: [
        msg("guest", 1500, "Hi there, is a 1pm checkout possible on our last day instead of 10am? Happy to pay extra."),
        msg("ai", 1499, "Thanks Priya, I've asked your host about a late checkout and they'll confirm."),
      ],
      draft: null,
      flag: { reason: "late_checkout", summary: "Asks for a 1pm checkout, happy to pay" },
      unread: 0,
    },
    {
      id: "c-james",
      propertyId: slot(2),
      guestName: "James",
      checkIn: addDays(today, -4),
      checkOut: addDays(today, -1),
      messages: [
        msg("guest", 600, "Hey, just wanted to own up: we chipped one of the wine glasses last night. Really sorry! Happy to cover it."),
      ],
      draft: null,
      flag: { reason: "damage", summary: "Chipped a wine glass, offers to pay" },
      unread: 1,
    },
    {
      id: "c-tom",
      propertyId: slot(2),
      guestName: "Tom",
      checkIn: addDays(today, 1),
      checkOut: addDays(today, 3),
      messages: [
        msg("guest", 180, "Hi, what time is check-in and where should we park?"),
        msg("ai", 179, "Hi Tom! Check-in is from 3pm. There's off-street parking for one car in the driveway; please don't park on the lawn. See you tomorrow!"),
        msg("guest", 25, "Awesome. Are we okay to bring our dog? She's very well behaved."),
      ],
      draft: {
        id: "d-tom",
        text: "Thanks for asking, Tom! Unfortunately the property isn't pet friendly, so we can't host your dog this time. There are some good dog boarding options nearby if that helps.",
        createdAt: at(24),
      },
      flag: null,
      unread: 0,
    },
    {
      id: "c-hannah",
      propertyId: slot(0),
      guestName: "Hannah",
      checkIn: addDays(today, 10),
      checkOut: addDays(today, 14),
      messages: [msg("guest", 60, "Hi! What's the easiest way to get to you from Wellington Airport?")],
      draft: {
        id: "d-hannah",
        text: "Hi Hannah! The easiest way is to hire a car at the airport, as there's free parking on site. If you'd rather not drive, a taxi or Uber from the airport works well too.",
        createdAt: at(59),
      },
      flag: null,
      unread: 0,
    },
  ];

  const unanswered: UnansweredQuestion[] = [
    { id: "q-ev", propertyId: slot(1), conversationId: "c-mei", guestName: "Mei", question: "Is there anywhere to charge an EV at or near the property?", askedAt: at(300) },
    { id: "q-cot", propertyId: slot(0), conversationId: "c-sophie", guestName: "Sophie", question: "Do you have a portable cot or highchair?", askedAt: at(2900) },
    { id: "q-hairdryer", propertyId: slot(0), conversationId: "c-hannah", guestName: "Hannah", question: "Is there a hair dryer?", askedAt: at(4300) },
    { id: "q-swim", propertyId: slot(2), conversationId: "c-tom", guestName: "Tom", question: "Is the nearest beach safe for kids to swim at?", askedAt: at(5200) },
  ];

  return {
    key: properties.map((p) => p.id).join(","),
    properties: props,
    connections,
    conversations,
    unanswered,
    sentThisSession: 0,
  };
}

const lastActivity = (c: Conversation) => c.messages[c.messages.length - 1]?.sentAt ?? "";

function current(): State {
  if (!state) throw new Error("Guest replies not loaded yet.");
  return state;
}

function update(conversationId: string, change: (c: Conversation) => Conversation) {
  const s = current();
  s.conversations = s.conversations.map((c) => (c.id === conversationId ? change(c) : c));
  listeners.forEach((l) => l());
}

const append = (c: Conversation, sender: GuestMessage["sender"], text: string): Conversation => ({
  ...c,
  messages: [...c.messages, { id: uid("m"), sender, text, sentAt: new Date().toISOString() }],
});

export const dummyGuestRepliesSource: GuestRepliesSource = {
  async load(properties) {
    const key = properties.map((p) => p.id).join(",");
    if (!state || state.key !== key) state = build(properties);
    // Names can change in the scheduler without changing the ids.
    if (properties.length > 0) state.properties = properties;
    const s = state;
    const snapshot: GuestRepliesSnapshot = {
      properties: s.properties,
      connections: s.connections,
      conversations: [...s.conversations].sort((a, b) => lastActivity(b).localeCompare(lastActivity(a))),
      unanswered: [...s.unanswered],
      stats: {
        questionsAnsweredThisMonth: BASE_ANSWERED + s.sentThisSession,
        averageReplySeconds: AVERAGE_REPLY_SECONDS,
      },
    };
    return structuredClone(snapshot);
  },

  async sendReply(conversationId, text) {
    update(conversationId, (c) => append(c, "host", text));
  },

  async sendDraft(conversationId, text) {
    const s = current();
    const draft = s.conversations.find((c) => c.id === conversationId)?.draft;
    if (!draft) return;
    // Sent as written by the AI unless the host changed it.
    const edited = text.trim() !== draft.text.trim();
    if (!edited) s.sentThisSession++;
    update(conversationId, (c) => ({ ...append(c, edited ? "host" : "ai", text), draft: null }));
  },

  async discardDraft(conversationId) {
    update(conversationId, (c) => ({ ...c, draft: null }));
  },

  async markRead(conversationId) {
    if (current().conversations.find((c) => c.id === conversationId)?.unread) {
      update(conversationId, (c) => ({ ...c, unread: 0 }));
    }
  },

  async resolveFlag(conversationId) {
    update(conversationId, (c) => ({ ...c, flag: null }));
  },

  async dismissUnanswered(questionId) {
    const s = current();
    s.unanswered = s.unanswered.filter((q) => q.id !== questionId);
    listeners.forEach((l) => l());
  },

  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
