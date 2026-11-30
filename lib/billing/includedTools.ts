import { EVENTS_LIVE } from "@/lib/events/config";
import { HOST_TOOLS_PLAN } from "./plans";

// The "What's included" list on /pricing, /signup, /subscribe and Billing.
// Kept out of plans.ts, which scripts/stripe-setup.ts loads with plain Node
// and so can't import anything.
export type IncludedTool = { name: string; detail: string; comingSoon?: boolean };

export const INCLUDED_TOOLS: IncludedTool[] = [
  {
    name: "Cleaning Scheduler",
    detail: `Cleaners booked around every check-out, up to ${HOST_TOOLS_PLAN.cleaningEmailsPerMonth} cleaner emails a month`,
  },
  {
    name: "Listing Optimiser",
    detail: `Sharper titles, descriptions and amenities, ${HOST_TOOLS_PLAN.listingOptimisationsPerMonth} optimisations a month`,
  },
  {
    name: "Image Refinery",
    detail: `Enhanced, well-ordered listing photos, ${HOST_TOOLS_PLAN.aiEnhancesPerMonth} AI enhances a month`,
  },
  {
    name: "Walkthrough Builder",
    detail: `${HOST_TOOLS_PLAN.walkthroughVideosPerMonth} AI walkthrough videos a month`,
  },
  // Left out until it shows real events (lib/events/config.ts).
  ...(EVENTS_LIVE ? [{ name: "Event Finder", detail: "Local events that drive demand" }] : []),
  { name: "AI Guest Replies", detail: "AI-drafted replies to guest questions, from your house info" },
];

// The list with AI Guest Replies marked "Coming soon" while it can't run
// (lib/guest-replies/availability.ts).
export function includedTools(guestRepliesLive: boolean): IncludedTool[] {
  if (guestRepliesLive) return INCLUDED_TOOLS;
  return INCLUDED_TOOLS.map((t) =>
    t.name === "AI Guest Replies" ? { ...t, detail: "Coming soon, at no extra cost", comingSoon: true } : t
  );
}
