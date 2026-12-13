"use client";

import { addDays, todayISO } from "@/lib/cleaning/dates";
import { LIST_PRICES, monthlyTotal } from "@/lib/billing/plans";
import { dummyGuestRepliesSource } from "@/lib/guest-replies/dummy";
import type { GuestRepliesInbox } from "@/lib/guest-replies/types";
import { SECTION_IDS, type SectionId } from "@/lib/listing/types";
import {
  DEMO_LISTING_RESULTS,
  DEMO_PROPERTIES,
  DEMO_UNREAD,
  demoBookings,
  demoUnreadJobKey,
  plannedClean,
  demoEvents,
  demoPhotoAdvice,
  icalUrlFor,
} from "./data";
import { demoNightlyRates, demoReports } from "./reports";
import { demoNewsletter, demoNewsletterRead } from "./newsletter";

// Answers the dashboard's /api calls for the demo account, in the
// browser, with made-up results (see ./install.ts). Nothing is sent
// anywhere: no emails, no AI calls, no Airbnb or Eventfinda requests.

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// How long the made-up "work" takes, so loading states show briefly.
const DELAY = { sync: 1600, listing: 2200, enhance: 1400, aiEnhance: 2400, advice: 1200, events: 700, walkthrough: 1800, walkthroughClip: 1500 };

// Optional emails the demo host has turned off (Account > Email settings).
const demoEmailSettings: Record<string, boolean> = {};

// The demo walkthrough being "made" (one at a time, like the real one).
let demoWalkthrough = { clips: 0, startedAt: 0 };

const bodyOf = (init?: RequestInit) => {
  try {
    return typeof init?.body === "string" ? JSON.parse(init.body) : null;
  } catch {
    return null;
  }
};

const nzToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());

// Enhanced photos aren't made up: the screenshot script hands the page the
// real Auto and AI results for each demo photo (made beforehand with
// lib/images), keyed by file name. A photo without one gets an error.
declare global {
  interface Window {
    __autobnbsDemoPhotos?: Record<string, { auto?: string; ai?: string }>;
  }
}

async function enhancedPhoto(name: string, kind: "auto" | "ai"): Promise<Blob | null> {
  const url = window.__autobnbsDemoPhotos?.[name]?.[kind];
  return url ? (await fetch(url)).blob() : null;
}

async function guestInbox(): Promise<GuestRepliesInbox> {
  const snapshot = await dummyGuestRepliesSource.load(DEMO_PROPERTIES.map((p) => ({ id: p.id, name: p.name })));
  return {
    linkedPropertyIds: Object.entries(snapshot.connections)
      .filter(([, status]) => status === "connected")
      .map(([id]) => id),
    conversations: snapshot.conversations,
    unanswered: snapshot.unanswered,
    stats: snapshot.stats,
    testMode: false,
  };
}

async function guestAction(body: Record<string, string>) {
  const s = dummyGuestRepliesSource;
  switch (body.action) {
    case "reply":
      return s.sendReply(body.conversationId, body.text);
    case "send_draft":
      return s.sendDraft(body.conversationId, body.text);
    case "discard_draft":
      return s.discardDraft(body.conversationId);
    case "mark_read":
      return s.markRead(body.conversationId);
    case "resolve_flag":
      return s.resolveFlag(body.conversationId);
    case "dismiss_unanswered":
      return s.dismissUnanswered(body.questionId);
  }
}

// The cleaners' answers to this week's cleans (lib/demo/data.ts THIS_WEEK):
// confirmed ones, and Ana's "can't make it" with her reason.
function cleanerResponses(jobIds: string[]) {
  const names: Record<string, string> = { "demo-bach": "Ana Tupou", "demo-studio": "Ben Hartley", "demo-cottage": "Lucy Ngata" };
  const responses: Record<string, unknown> = {};
  for (const id of jobIds) {
    const plan = plannedClean(id);
    if (!plan || (plan.status !== "confirmed" && plan.status !== "declined")) continue;
    responses[id] = {
      action: plan.status === "confirmed" ? "confirm" : "decline",
      message: plan.message ?? "",
      cleanerName: names[id.split(":")[0]] ?? "Your cleaner",
      // Answered after the job was sent (two days ago).
      respondedAt: new Date(Date.now() - 29 * 3_600_000).toISOString(),
    };
  }
  return responses;
}

// Ana's message about Thursday's turnover: unread until the chat is opened.
let unreadSeen = false;
const sentAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
function demoThread(jobId: string) {
  if (jobId !== demoUnreadJobKey()) return [];
  return [
    { id: 1, sender: "host", name: "Kiri", message: "Hi Ana, Thursday is a quick turnaround, the next guests arrive at 3.", sentAt: sentAgo(30), readAt: null },
    { id: 2, sender: "cleaner", name: DEMO_UNREAD.name, message: DEMO_UNREAD.message, sentAt: sentAgo(2), readAt: unreadSeen ? sentAgo(0) : null },
  ];
}

export async function demoApi(url: URL, init?: RequestInit): Promise<Response> {
  const path = url.pathname;
  const method = (init?.method ?? "GET").toUpperCase();
  const body = bodyOf(init);

  if (path === "/api/cleaning/ical") {
    await wait(DELAY.sync);
    const property = DEMO_PROPERTIES.find((p) => icalUrlFor(p.id) === body?.url);
    return property ? json({ bookings: demoBookings(property.id, true).filter((b) => b.end >= todayISO()) }) : json({ error: "Calendar not found." }, 404);
  }
  if (path === "/api/cleaning/send" || path === "/api/cleaning/jobs") {
    // The demo can't email anyone; the change itself isn't kept.
    await wait(700);
    return json({ sent: true, jobId: body?.jobId });
  }
  if (path === "/api/cleaning/sync") {
    await wait(DELAY.sync);
    return json({ syncs: [] });
  }
  if (path === "/api/cleaning/responses") return json({ responses: cleanerResponses(body?.jobIds ?? []) });
  if (path === "/api/cleaning/messages/unread") {
    const key = demoUnreadJobKey();
    const asked = (body?.jobIds ?? []) as string[];
    return json({
      unread: !unreadSeen && asked.includes(key) ? { [key]: { count: 1, latestName: DEMO_UNREAD.name, latestAt: sentAgo(2) } } : {},
    });
  }
  if (path === "/api/cleaning/messages/thread") {
    const responses = cleanerResponses([body?.jobId]);
    return json({ responses: Object.values(responses), messages: demoThread(body?.jobId) });
  }
  if (path === "/api/cleaning/messages/read") {
    if (body?.jobId === demoUnreadJobKey()) unreadSeen = true;
    return json({ ok: true });
  }
  if (path === "/api/cleaning/messages/send") {
    return json({ message: { id: Date.now(), sender: "host", name: "Kiri", message: body?.message ?? "", sentAt: new Date().toISOString(), readAt: null }, emailed: true });
  }

  if (path === "/api/listing/optimise") {
    await wait(body?.section ? DELAY.listing / 2 : DELAY.listing);
    const ids: SectionId[] = body?.section ? [body.section] : [...SECTION_IDS];
    return json({ results: Object.fromEntries(ids.map((id) => [id, { ok: true, data: DEMO_LISTING_RESULTS[id] }])) });
  }

  // The made-up host has already agreed to the photo accuracy notice.
  if (path === "/api/images/accept") return json({ acceptedAt: "2026-11-01T00:00:00Z" });

  if (path === "/api/images/enhance" || path === "/api/images/ai-enhance") {
    const photo = (init?.body as FormData | undefined)?.get("photo");
    if (!(photo instanceof File)) return json({ error: "No photo." }, 400);
    const ai = path.endsWith("ai-enhance");
    await wait(ai ? DELAY.aiEnhance : DELAY.enhance);
    const result = await enhancedPhoto(photo.name, ai ? "ai" : "auto");
    if (!result) return json({ error: "The demo has no enhanced version of this photo." }, 404);
    return new Response(result, { headers: { "Content-Type": "image/jpeg" } });
  }
  if (path === "/api/images/advice") {
    await wait(DELAY.advice);
    return json(demoPhotoAdvice((body?.thumbs ?? []).length));
  }

  if (path === "/api/walkthrough/generate") {
    await wait(DELAY.walkthrough);
    demoWalkthrough = { clips: (init?.body as FormData | undefined)?.getAll("photos").length ?? 0, startedAt: Date.now() };
    return json({ id: "demo-walkthrough", clips: demoWalkthrough.clips });
  }
  if (path === "/api/walkthrough/demo-walkthrough") {
    // Clips finish one by one, then the video is ready. The video itself
    // (/api/walkthrough/demo-walkthrough/video) is a real one the
    // screenshot script serves; nothing is made here.
    const { clips, startedAt } = demoWalkthrough;
    const done = Math.min(clips, Math.floor((Date.now() - startedAt) / DELAY.walkthroughClip));
    const finished = done >= clips;
    return json({ status: finished ? "succeeded" : "running", clipsTotal: clips, clipsDone: done, dropped: [], error: null, hasVideo: finished });
  }

  if (path === "/api/events/search") {
    await wait(DELAY.events);
    const from = nzToday();
    const days = body?.days ?? 60;
    const property = DEMO_PROPERTIES.find((p) => p.address === body?.location);
    return json({
      place: { name: property?.address ?? body?.location ?? "Kāpiti Coast", lat: -40.914, lng: 175.008 },
      from,
      to: addDays(from, days - 1),
      events: demoEvents(from, days),
      capped: false,
    });
  }

  if (path === "/api/guest-replies" && method === "GET") return json(await guestInbox());
  if (path === "/api/guest-replies/action") {
    await guestAction(body ?? {});
    return json({ ok: true });
  }

  // Newsletter: three made-up issues, the newest unread (./newsletter.ts).
  if (path === "/api/newsletter/issues") return json(demoNewsletter());
  if (path === "/api/newsletter/read") {
    demoNewsletterRead();
    return json({ ok: true });
  }

  // Reports: six made-up saved months and this month so far (./reports.ts).
  if (path === "/api/reports") return json(demoReports());
  if (path === "/api/reports/rate") {
    const id = method === "POST" ? body?.propertyId : url.searchParams.get("propertyId");
    if (!(id in demoNightlyRates)) return json({ error: "Unknown property." }, 404);
    if (method === "POST") demoNightlyRates[id] = body?.rate ?? null;
    return json({ rate: demoNightlyRates[id] });
  }

  // Email settings: every optional email on; changes are kept until reload.
  if (path === "/api/account/email-settings") {
    if (method === "POST" && typeof body?.id === "string") {
      if (body.enabled) delete demoEmailSettings[body.id];
      else demoEmailSettings[body.id] = false;
    }
    return json({ settings: { ...demoEmailSettings } });
  }

  // A made-up 3-property plan, so Billing shows what a subscriber sees (and
  // no "Subscribe" link out to the real sign-up).
  if (path === "/api/billing/subscription" && method === "GET") {
    return json({
      subscription: {
        status: "active",
        properties: 3,
        slots: 3,
        monthlyTotal: monthlyTotal(3, LIST_PRICES),
        prices: LIST_PRICES,
        foundingMember: false,
        nextBillingDate: addDays(nzToday(), 12),
        cancelAt: null,
      },
    });
  }

  console.warn(`[demo] No demo response for ${method} ${path}`);
  return json({ error: "Not available in the demo." }, 404);
}
