"use client";

import type { NewsletterResponse, PublishedIssue } from "@/lib/newsletter/types";

// Three made-up newsletter issues for the demo's Newsletter page. The
// newest is unread until it's opened (kept until reload). Sample writing
// only: the Airbnb details are illustrative, not advice.

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

const ISSUES: PublishedIssue[] = [
  {
    id: "demo-issue-3",
    slug: "new-in-host-tools-reports-and-help-chat",
    title: "New in Host Tools: monthly Reports and a help chat",
    summary: "See how each property did month by month, how much time Host Tools saved you, and get quick answers from the new help chat.",
    publishedAt: daysAgo(3),
    body: `## Reports, month by month

The new **Reports** page in your dashboard shows how each property is doing: nights booked, occupancy, cleans, guest messages answered and more. Arrows show the change from the month before.

- **This month so far** updates as you go.
- A report for each past month is saved on the 1st, and we'll email you when it's ready.
- Add an average nightly rate on a property to see an *estimated* income.

![The Cleaning Scheduler in Host Tools](/host-tools/cleaning-scheduler.webp)

## A help chat, right where you work

Tap **Ask a question** in the corner of any page for quick answers about Host Tools, from our help pages. If it can't help, it puts you through to us.

## Coming next

1. Event Finder going live for every property
2. More report history
3. Faster photo enhancing

Questions or ideas? [Get in touch](/contact). We read everything.`,
  },
  {
    id: "demo-issue-2",
    slug: "summer-pricing-tips",
    title: "Summer pricing tips for NZ hosts",
    summary: "Summer is when most Kiwi hosts earn the most. Five practical ways to price it well without scaring off bookings.",
    publishedAt: daysAgo(34),
    body: `Summer brings the busiest weeks of the year for most New Zealand hosts. A few small changes now can make a real difference.

## 1. Price the peaks, not the whole season

Christmas to mid-January and long weekends fill first. Raise those nights more than ordinary summer weekdays.

## 2. Watch local events

Concerts, festivals and sports bring visitors from out of town. **Event Finder** in Host Tools shows what's on near each property, so you can price those dates up early.

## 3. Set a sensible minimum stay

- Two or three nights over the peak weeks keeps cleaning costs down.
- Shorten it again in the last week or two if dates are still empty.

## 4. Fill the gaps

One- and two-night gaps between bookings are hard to sell. Allow shorter stays for those nights only, or offer a small discount.

## 5. Make your listing work harder

Fresh summer photos and a clear, honest description help guests choose you. The **Listing Optimiser** and **Image Refinery** can help.

> The best price is one that books. Check how your calendar is filling every week and adjust.`,
  },
  {
    id: "demo-issue-1",
    slug: "airbnb-fee-changes",
    title: "Airbnb fee changes: what hosts should check",
    summary: "Airbnb has been changing how its service fees are split between hosts and guests. Here's what to look at in your account.",
    publishedAt: daysAgo(66),
    body: `Airbnb has been moving more hosts to a single fee that the host pays, instead of splitting it between the host and the guest. If your account has changed, your prices may need a look.

## What to check

- **Your fee setting:** in Airbnb, look at the earnings and pricing settings for each listing to see which fee structure it's on.
- **Your nightly prices:** if you now pay the whole fee, guests see a lower total, so you may want to raise your nightly price a little to keep your earnings the same.
- **Your earnings:** compare a recent payout with one from before the change.

## Our suggestion

Don't change everything at once. Adjust one listing, watch bookings for a couple of weeks, then do the rest.

For the exact details for your account, see [Airbnb's Help Centre](https://www.airbnb.co.nz/help). Questions about how this affects your listing? [Contact us](/contact).`,
  },
];

let unread = true;

export function demoNewsletter(): NewsletterResponse {
  return { issues: ISSUES, unread };
}

export function demoNewsletterRead() {
  unread = false;
}
