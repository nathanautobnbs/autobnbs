import { addDays, todayISO, weekdayMondayFirst } from "@/lib/cleaning/dates";
import type { ISODate } from "@/lib/cleaning/types";
import type { EventCategory, EventSize, LocalEvent } from "@/lib/events/types";
import type { ListingInput, SectionResults } from "@/lib/listing/types";
import { usageMonth } from "@/lib/billing/usageLimits";
import type { Tables } from "./supabase";

// The made-up demo host behind /demo/dashboard, used for the marketing
// screenshots. Every name, address, email and phone number here is
// invented: no real host, guest, cleaner or customer data. Dates are
// relative to today, so the calendar is always current.

export const DEMO_USER = { id: "00000000-0000-4000-8000-00000000d3e0", email: "kiri@kapiti-stays.example" };

export const DEMO_PROPERTIES = [
  {
    id: "demo-bach",
    name: "Paraparaumu Beach Bach",
    address: "Paraparaumu Beach, Kāpiti Coast",
    cleaner: "demo-ana",
    notes: "Lockbox by the front door. Spare linen is in the hall cupboard.",
  },
  {
    id: "demo-studio",
    name: "Te Aro Studio Apartment",
    address: "Te Aro, Wellington",
    cleaner: "demo-ben",
    notes: "Building fob is in the lockbox. Bins are in the basement.",
  },
  {
    id: "demo-cottage",
    name: "Waikanae River Cottage",
    address: "Waikanae, Kāpiti Coast",
    cleaner: "demo-lucy",
    notes: "Gate code on the job email. Please water the planters.",
  },
] as const;

const CLEANERS = [
  { id: "demo-ana", name: "Ana Tupou", email: "ana.cleans@example.com", phone: "021 555 0142" },
  { id: "demo-ben", name: "Ben Hartley", email: "ben.hartley@example.com", phone: "022 555 0178" },
  { id: "demo-lucy", name: "Lucy Ngata", email: "lucy.ngata@example.com", phone: "027 555 0115" },
];

// Stays as [check-in, checkout] days from this week's Monday (0 = Monday,
// 6 = Sunday), so this week always looks like a busy host's. Back-to-back
// stays make same-day turnovers. Day 22 is busy: all three check out, so
// the month calendar shows "+1 more".
const STAYS: Record<string, [number, number][]> = {
  "demo-bach": [[-9, -5], [-2, 0], [1, 3], [3, 5], [7, 10], [14, 17], [18, 22], [25, 28], [30, 33], [35, 39], [41, 44], [46, 50], [53, 56]],
  "demo-studio": [[-6, -3], [-1, 1], [2, 4], [5, 6], [9, 12], [14, 15], [19, 22], [26, 30], [32, 34], [36, 40], [43, 45], [48, 51], [54, 57]],
  "demo-cottage": [[-8, -4], [-3, 2], [4, 9], [12, 16], [19, 22], [25, 28], [31, 38], [42, 46], [50, 55]],
};
const BLOCKED: Record<string, [number, number][]> = {
  "demo-studio": [[16, 18]],
  "demo-cottage": [[-14, -11], [29, 31]],
  "demo-bach": [[59, 63]],
};
// Older stays Airbnb has already dropped from the calendar feed: only in
// booking_history (completed), so the calendar still shows them.
const PAST_STAYS: Record<string, [number, number][]> = {
  "demo-bach": [[-40, -36], [-34, -31], [-29, -25], [-22, -19], [-16, -12]],
  "demo-studio": [[-38, -35], [-33, -29], [-27, -24], [-21, -18], [-15, -13], [-11, -8]],
  "demo-cottage": [[-37, -31], [-28, -24], [-21, -17]],
};

// A booking that only arrives on the first calendar sync, so the
// scheduler visibly picks up a new stay (and its clean).
export const NEW_BOOKING = { propertyId: "demo-bach", stay: [11, 13] as [number, number] };

// This week's and next week's cleans, by property and checkout day (from
// Monday): every status a busy host sees. Anything not listed is "not sent" (future) or
// done (before this week).
type PlannedClean = { status: "confirmed" | "sent" | "declined" | "not_sent"; message?: string };
const THIS_WEEK: Record<string, Record<number, PlannedClean>> = {
  "demo-bach": {
    0: { status: "confirmed", message: "All done, see you Thursday!" },
    3: { status: "sent" }, // same-day turnover; Ana has messaged about it
    5: { status: "declined", message: "Sorry, I've got a family thing that day." },
    10: { status: "declined", message: "I'm away that morning." }, // next week: suggested the day after (DEMO_SUGGESTION)
  },
  "demo-studio": { 1: { status: "confirmed" }, 4: { status: "not_sent" }, 6: { status: "sent" }, 12: { status: "confirmed" } },
  "demo-cottage": { 2: { status: "confirmed" }, 9: { status: "sent" } },
};
const DEMO_SUGGESTION = { day: 10, time: "10:00" };
// Ana's unread message about Thursday's same-day turnover.
export const DEMO_UNREAD = { propertyId: "demo-bach", day: 3, name: "Ana Tupou", message: "The next guests arrive at 3, so I'll start at 10 sharp. Is the spare linen still in the hall cupboard?" };

export const demoMonday = () => {
  const today = todayISO();
  return addDays(today, -weekdayMondayFirst(today));
};

export type DemoBooking = { uid: string; start: ISODate; end: ISODate; kind: "reserved" | "blocked" };

export function demoBookings(propertyId: string, includeNew: boolean): DemoBooking[] {
  const monday = demoMonday();
  const stays = [...(STAYS[propertyId] ?? []), ...(includeNew && propertyId === NEW_BOOKING.propertyId ? [NEW_BOOKING.stay] : [])];
  return [
    ...stays.map(([a, b], i) => ({ uid: `${propertyId}-r${i}-${a}`, start: addDays(monday, a), end: addDays(monday, b), kind: "reserved" as const })),
    ...(BLOCKED[propertyId] ?? []).map(([a, b], i) => ({ uid: `${propertyId}-b${i}`, start: addDays(monday, a), end: addDays(monday, b), kind: "blocked" as const })),
  ].sort((x, y) => x.start.localeCompare(y.start));
}

export function demoPastStays(propertyId: string): DemoBooking[] {
  const monday = demoMonday();
  return (PAST_STAYS[propertyId] ?? []).map(([a, b], i) => ({ uid: `${propertyId}-p${i}-${a}`, start: addDays(monday, a), end: addDays(monday, b), kind: "reserved" as const }));
}

// The planned status of a booking clean (by its job key), if it's this week's.
export function plannedClean(jobKey: string): PlannedClean | null {
  const [propertyId, date] = jobKey.split(":");
  const day = Math.round((Date.parse(date ?? "") - Date.parse(demoMonday())) / 86_400_000);
  return THIS_WEEK[propertyId]?.[day] ?? null;
}

export const demoUnreadJobKey = () => `${DEMO_UNREAD.propertyId}:${addDays(demoMonday(), DEMO_UNREAD.day)}`;

export const icalUrlFor = (propertyId: string) => `https://www.airbnb.co.nz/calendar/ical/demo-${propertyId}.ics?s=demo`;

const HOUSE_INFO: Record<string, Record<string, string>> = {
  "demo-bach": {
    wifi_name: "BachLife",
    wifi_password: "sandy-toes-24",
    check_in_time: "15:00",
    check_in_steps: "The lockbox is beside the front door (code in your Airbnb message). Lights are on the left as you walk in.",
    check_out_time: "10:00",
    check_out_steps: "Run the dishwasher, leave used towels in the laundry and pop the key back in the lockbox.",
    parking: "Two cars fit in the driveway. Please don't park on the lawn.",
    house_rules: "No smoking, no parties, quiet after 10pm. Sorry, no pets.",
    appliances: "Heat pump remote is in the top drawer of the TV unit. Press the green button, then MODE until you see the sun.",
    rubbish: "Red bin for rubbish, yellow for recycling. Bins go out on Tuesday night.",
    emergency_contacts: "Emergencies: 111. Host: Kiri on 021 555 0199.",
    local_tips: "Coffee at the beach shops is great, the supermarket is five minutes' drive, and the walk along the beach to the river mouth is a must at sunset.",
    other_notes: "",
  },
  "demo-studio": {
    wifi_name: "TeAroStudio",
    wifi_password: "cuba-street-7",
    check_in_time: "14:00",
    check_in_steps: "Use the building fob from the lockbox at the entrance. The studio is on level 3.",
    check_out_time: "10:00",
    check_out_steps: "",
    parking: "No parking on site. There's a paid car park around the corner.",
    house_rules: "No smoking or parties. Quiet after 10pm for the neighbours.",
    appliances: "",
    rubbish: "",
    emergency_contacts: "Emergencies: 111. Host: Kiri on 021 555 0199.",
    local_tips: "",
    other_notes: "",
  },
  "demo-cottage": { check_in_time: "15:00", check_out_time: "10:00" },
};

const EMPTY_INFO = {
  wifi_name: "",
  wifi_password: "",
  check_in_time: "",
  check_in_steps: "",
  check_out_time: "",
  check_out_steps: "",
  parking: "",
  house_rules: "",
  appliances: "",
  rubbish: "",
  emergency_contacts: "",
  local_tips: "",
  other_notes: "",
};

export const DEMO_LISTING_DRAFT: ListingInput = {
  title: "Beach bach close to the sea",
  description:
    "Our bach is a short walk to the beach. It has 3 bedrooms and sleeps 6. There is a kitchen, a deck with a BBQ and a heat pump. Kapiti Island views from the deck. Good for families. Shops and cafes nearby. Parking for 2 cars.",
  amenities: ["Wi-Fi", "Kitchen", "Washing machine", "Heating", "Free parking on premises", "BBQ", "Patio or balcony", "Beach access"],
  propertyType: "Bach",
  location: "Paraparaumu Beach, Kāpiti Coast",
  suits: "Families, Couples",
  tone: "warm",
};

export const DEMO_LISTING_RESULTS: SectionResults = {
  sellingPoints: {
    points: ["Short walk to the beach", "Kāpiti Island views from the deck", "Sleeps 6 in 3 bedrooms", "Deck with a BBQ", "Parking for 2 cars"],
  },
  titles: {
    titles: [
      { title: "Sunny Beach Bach, Kāpiti Island Views, Sleeps 6", angle: "Leads with the view and space for families", length: 46 },
      { title: "Family Bach Steps from Paraparaumu Beach", angle: "Puts the beach front and centre", length: 40 },
      { title: "3-Bed Beach Bach with Deck, BBQ & Sea Views", angle: "Lists what guests filter for", length: 43 },
    ],
  },
  summary: {
    text: "Wake up to views of Kāpiti Island from the deck of this sunny three-bedroom bach, a short stroll from Paraparaumu Beach. Fire up the BBQ after a day on the sand, cosy up with the heat pump on cooler nights, and walk to the beach shops for your morning coffee. With room for six and parking for two cars, it's an easy, relaxed base for families and couples.",
  },
  theSpace: {
    text: "The bach has three bedrooms: a queen in the main, a double in the second and two singles in the third, so it sleeps six. The open-plan kitchen and living area opens onto a sunny deck with outdoor seating and a BBQ, looking out to Kāpiti Island. The kitchen has everything you need to cook, and there's a washing machine for sandy beach gear. A heat pump keeps the living area warm year-round. [Add the bathroom setup, e.g. shower over bath.]",
  },
  guestAccess: {
    text: "You'll have the whole bach to yourselves, including the deck and the driveway, which fits two cars. Check-in is self check-in with a lockbox, so you can arrive any time after 3pm.",
  },
  otherThings: {
    text: "The beach is a short walk away, and the beach shops, cafés and a supermarket are a few minutes' drive. The bach isn't suitable for pets, and parties aren't allowed. [Add anything guests should know about stairs or accessibility.]",
  },
  review: {
    oldScore: 52,
    newScore: 87,
    summary: "The new listing leads with what makes the bach special, the view and the beach, and gives guests the details they search and filter for.",
    changes: [
      { title: "A title that sells the view", detail: "The new title names Kāpiti Island and the beach, the two things guests in this area search for most." },
      { title: "Clear sleeping arrangements", detail: "Families can see at a glance that it sleeps six and how the beds are set up." },
      { title: "Amenities worked into the story", detail: "The deck, BBQ, heat pump and parking now appear in the description, not just the amenities list." },
      { title: "Self check-in up front", detail: "Mentioning the lockbox reassures late arrivals." },
    ],
    keywords: ["Paraparaumu Beach", "Kāpiti Island views", "family bach", "sleeps 6", "BBQ deck"],
  },
};

// What /api/images/advice returns, for `count` photos.
export const demoPhotoAdvice = (count: number) => ({
  cover: { index: 0, reason: "The open-plan dining and kitchen shot shows the space and the light best, so it makes the strongest first impression." },
  order: Array.from({ length: count }, (_, i) => i),
  orderReason: "Lead with the open-plan living area, then the kitchen, then the hallway to the bedrooms, the way a guest walks through.",
});

type EventSeed = [name: string, category: EventCategory, size: EventSize, days: number[], venue: string, town: string, lat: number, lng: number];

// Invented events around the Kāpiti Coast, spread over the next two
// months, with a couple of busy weekends.
const EVENTS: EventSeed[] = [
  ["Coastline Summer Sounds", "festivals", "large", [15, 16], "Coast Showgrounds", "Paraparaumu", -40.92, 175.02],
  ["Sandbar Sessions: Live on the Lawn", "concerts", "medium", [15], "Town Centre Green", "Paraparaumu", -40.915, 175.006],
  ["Kāpiti Coast Night Market", "markets", "small", [2, 9, 16, 23, 30, 37, 44], "Raumati Village Square", "Raumati Beach", -40.933, 174.98],
  ["Island View Half Marathon", "sports", "large", [22], "Beachfront Domain", "Paraparaumu Beach", -40.894, 174.98],
  ["Riverside Craft Beer & Food Day", "festivals", "medium", [22, 23], "Waikanae River Park", "Waikanae", -40.87, 175.06],
  ["Twilight Cinema by the Sea", "community", "small", [8, 29], "Seaside Reserve", "Paraparaumu Beach", -40.893, 174.979],
  ["Coastal Artists' Open Studios", "arts", "small", [28, 29, 30], "Studios across the coast", "Kāpiti Coast", -40.91, 175.0],
  ["Summer Cricket: Coast vs City", "sports", "medium", [36], "Coast Cricket Ground", "Raumati", -40.938, 174.987],
  ["New Year's Eve Beach Party", "festivals", "large", [54], "Paraparaumu Beach Foreshore", "Paraparaumu Beach", -40.892, 174.978],
  ["Garden Trail Weekend", "community", "medium", [42, 43], "Gardens across Waikanae", "Waikanae", -40.875, 175.065],
  ["Jazz in the Gardens", "concerts", "small", [12], "Riverside Gardens", "Waikanae", -40.86, 175.04],
  ["Small Business Expo", "conferences", "small", [19], "Community Hall", "Paraparaumu", -40.914, 175.008],
];

export function demoEvents(from: ISODate, rangeDays: number): LocalEvent[] {
  return EVENTS.flatMap(([name, category, size, offsets, venue, town, lat, lng], i) => {
    const days = offsets.filter((d) => d >= 0 && d < rangeDays).map((d) => addDays(from, d));
    if (days.length === 0) return [];
    return [{ id: `demo-event-${i}`, name, category, size, start: days[0], end: days[days.length - 1], days, venue, town, lat, lng, url: "https://www.eventfinda.co.nz" }];
  });
}

// The demo account's tables, freshly made.
export function demoTables(): Tables {
  const today = todayISO();
  const at = (days: number, hours = 0) => new Date(Date.now() + days * 86_400_000 + hours * 3_600_000).toISOString();
  const user_id = DEMO_USER.id;

  // The live calendar, as Airbnb sends it: stays that are over have
  // dropped off (they're in booking_history below).
  const bookings = DEMO_PROPERTIES.flatMap((p) =>
    demoBookings(p.id, false).filter((b) => b.end >= today).map((b, i) => ({ id: `${p.id}-${i}`, user_id, property_id: p.id, uid: b.uid, start_date: b.start, end_date: b.end, kind: b.kind })),
  );

  const monday = demoMonday();
  // Cleans before this week are done; this week's follow THIS_WEEK (sent a
  // couple of days ago); later ones haven't been sent yet.
  const statuses = DEMO_PROPERTIES.flatMap((p) =>
    [...demoPastStays(p.id), ...demoBookings(p.id, false)]
      .filter((b) => b.kind === "reserved")
      .map((b) => b.end)
      .filter((end, i, all) => all.indexOf(end) === i)
      .flatMap((end) => {
        const key = `${p.id}:${end}`;
        const offset = Math.round((Date.parse(end) - Date.parse(today)) / 86_400_000);
        if (end < monday) return [{ user_id, job_id: key, done: true, sent_at: at(offset - 3), chat_at: null }];
        const plan = plannedClean(key);
        if (plan && plan.status !== "not_sent") return [{ user_id, job_id: key, done: false, sent_at: at(-2, -3), chat_at: null }];
        return [];
      }),
  );
  const confirmOf = (key: string, sent: boolean, done: boolean) => {
    if (!sent) return null;
    if (done) return "confirmed";
    const plan = plannedClean(key);
    return plan?.status === "confirmed" ? "confirmed" : plan?.status === "declined" ? "declined" : "sent";
  };
  // The pre-arrival clean nobody has been asked to do yet.
  const unassigned = { id: "demo-pre-arrival", date: addDays(monday, 3), note: "Pre-arrival freshen up: air the rooms and make the beds." };

  return {
    host_details: [{ user_id, name: "Kiri Walsh", email: DEMO_USER.email, phone: "021 555 0199" }],
    properties: DEMO_PROPERTIES.map((p, i) => ({
      id: p.id,
      user_id,
      name: p.name,
      ical_url: icalUrlFor(p.id),
      address: p.address,
      notes: p.notes,
      default_cleaner_id: p.cleaner,
      backup_cleaner_id: p.id === "demo-bach" ? "demo-lucy" : null,
      last_synced_at: at(0, -2),
      created_at: `2026-0${i + 1}-01T00:00:00Z`,
    })),
    cleaners: CLEANERS.map((c, i) => ({ ...c, user_id, created_at: `2026-0${i + 1}-01T00:00:00Z` })),
    bookings,
    // Every stay the sync has seen (supabase/booking_history.sql): the live
    // calendar plus the older ones the feed no longer has.
    booking_history: DEMO_PROPERTIES.flatMap((p) => [
      ...demoPastStays(p.id).map((b) => ({ user_id, property_id: p.id, uid: b.uid, kind: b.kind, start_date: b.start, end_date: b.end, status: "completed" })),
      ...demoBookings(p.id, false).map((b) => ({ user_id, property_id: p.id, uid: b.uid, kind: b.kind, start_date: b.start, end_date: b.end, status: b.end >= today ? "listed" : "completed" })),
    ]),
    manual_jobs: [
      { id: "demo-deep-clean", user_id, property_id: "demo-cottage", date: addDays(monday, 18), time: "10:00", cleaner_id: "demo-lucy", note: "Deep clean before summer: windows, oven and deck.", created_at: "2026-01-01T00:00:00Z" },
      { id: unassigned.id, user_id, property_id: "demo-cottage", date: unassigned.date, time: "11:00", cleaner_id: null, note: unassigned.note, created_at: "2026-01-01T00:00:00Z" },
    ],
    job_statuses: statuses,
    // The cleans themselves (cleaning_jobs), one per checkout plus the deep clean.
    cleaning_jobs: [
      ...DEMO_PROPERTIES.flatMap((p) => {
        const reserved = [...demoPastStays(p.id), ...demoBookings(p.id, false)].filter((b) => b.kind === "reserved");
        return reserved
          .filter((b, i, all) => all.findIndex((o) => o.end === b.end) === i)
          .map((b) => {
            const key = `${p.id}:${b.end}`;
            const status = statuses.find((s) => s.job_id === key);
            const next = reserved.filter((n) => n.uid !== b.uid && n.start >= b.end).map((n) => n.start).sort()[0] ?? null;
            return {
              id: `job-${key}`, user_id, job_key: key, source: "ical", booking_uid: b.uid, property_id: p.id, date: b.end,
              start_time: null, duration_minutes: null, cleaner_id: null, note: "", next_check_in: next, status: "scheduled",
              cancelled_reason: null, cancelled_at: null, urgent: false, done: status?.done ?? false, sent_at: status?.sent_at ?? null,
              sent_cleaner_id: status?.sent_at ? p.cleaner : null, sent_date: status?.sent_at ? b.end : null, sent_start_time: null,
              confirm_status: confirmOf(key, !!status?.sent_at, !!status?.done),
              responded_at: ["confirmed", "declined"].includes(confirmOf(key, !!status?.sent_at, !!status?.done) ?? "") ? at(-1, -5) : null,
              reminder_sent_at: null,
              chat_at: null, created_at: "2026-01-01T00:00:00Z",
            };
          });
      }),
      {
        id: `job-${unassigned.id}`, user_id, job_key: `manual:${unassigned.id}`, source: "manual", booking_uid: null, property_id: "demo-cottage",
        date: unassigned.date, start_time: "11:00", duration_minutes: 120, cleaner_id: null, note: unassigned.note,
        next_check_in: addDays(monday, 4), status: "scheduled", cancelled_reason: null, cancelled_at: null, urgent: false, done: false,
        sent_at: null, sent_cleaner_id: null, sent_date: null, sent_start_time: null, confirm_status: null, responded_at: null,
        reminder_sent_at: null, chat_at: null, created_at: "2026-01-01T00:00:00Z",
      },
      {
        id: "job-demo-deep-clean", user_id, job_key: "manual:demo-deep-clean", source: "manual", booking_uid: null, property_id: "demo-cottage",
        date: addDays(monday, 18), start_time: "10:00", duration_minutes: 300, cleaner_id: "demo-lucy",
        note: "Deep clean before summer: windows, oven and deck.", next_check_in: null, status: "scheduled", cancelled_reason: null,
        cancelled_at: null, urgent: false, done: false, sent_at: null, sent_cleaner_id: null, sent_date: null, sent_start_time: null,
        confirm_status: null, responded_at: null, reminder_sent_at: null, chat_at: null, created_at: "2026-01-01T00:00:00Z",
      },
    ],
    // Ana can't do next week's Bach clean but suggested the next morning
    // (lib/cleaning/suggestion.ts). The demo database ignores the join, so
    // the job key is on the row.
    cleaning_notices: [
      {
        id: 1, user_id, job_id: `job-demo-bach:${addDays(monday, DEMO_SUGGESTION.day)}`, property_id: "demo-bach", kind: "suggestion",
        ref: "demo", audience: "host", show_on_dashboard: false, emailed_at: null, dismissed_at: null, created_at: at(0, -4),
        job: { job_key: `demo-bach:${addDays(monday, DEMO_SUGGESTION.day)}` },
        message: JSON.stringify({ date: addDays(monday, DEMO_SUGGESTION.day + 1), time: DEMO_SUGGESTION.time, note: "I'm away that morning.", cleanerName: "Ana Tupou" }),
      },
    ],
    // The activity feed (supabase/activity.sql): a few made-up recent events.
    activity: [
      { id: 6, user_id, property_id: "demo-bach", type: "guest.needs_host", title: "Tom needs you at Paraparaumu Beach Bach: Hot water not working", link: "/dashboard?section=guests&property=demo-bach", created_at: at(0, -1), read_at: null },
      { id: 5, user_id, property_id: "demo-studio", type: "cleaning.confirmed", title: "Aroha Ngata confirmed Saturday's clean at Te Aro Studio Apartment", link: "/dashboard?section=cleaning&property=demo-studio", created_at: at(0, -3), read_at: null },
      { id: 4, user_id, property_id: "demo-cottage", type: "cleaning.new", title: "New booking at Waikanae River Cottage: clean on Fri 27 Nov", link: "/dashboard?section=cleaning&property=demo-cottage", created_at: at(0, -6), read_at: null },
      { id: 3, user_id, property_id: "demo-bach", type: "walkthrough.ready", title: "Walkthrough video for Paraparaumu Beach Bach is ready", link: "/dashboard?section=walkthrough&property=demo-bach", created_at: at(-1), read_at: at(-1) },
      { id: 2, user_id, property_id: "demo-bach", type: "listing.optimised", title: "Listing optimised for Paraparaumu Beach Bach", link: "/dashboard?section=listing&property=demo-bach", created_at: at(-2), read_at: at(-2) },
      { id: 1, user_id, property_id: "demo-studio", type: "images.enhanced", title: "Photos at Te Aro Studio Apartment enhanced with AI", link: "/dashboard?section=images&property=demo-studio", created_at: at(-3), read_at: at(-3) },
    ],
    house_info: DEMO_PROPERTIES.map((p) => ({ user_id, property_id: p.id, ...EMPTY_INFO, ...HOUSE_INFO[p.id], updated_at: at(-3) })),
    ai_settings: [
      { user_id, property_id: "demo-bach", auto_reply: true, approve_first: false, tone: "friendly", quiet_hours_enabled: true, quiet_hours_from: "22:00", quiet_hours_to: "07:00" },
      { user_id, property_id: "demo-studio", auto_reply: true, approve_first: true, tone: "friendly", quiet_hours_enabled: false, quiet_hours_from: "22:00", quiet_hours_to: "07:00" },
    ],
    listing_drafts: [{ user_id, draft: DEMO_LISTING_DRAFT }],
    usage_counters: [
      { user_id, month: usageMonth(), metric: "emails", used: 46 },
      { user_id, month: usageMonth(), metric: "listing", used: 15 },
      { user_id, month: usageMonth(), metric: "ai_enhance", used: 18 },
      { user_id, month: usageMonth(), metric: "walkthrough", used: 1 },
    ],
  };
}
