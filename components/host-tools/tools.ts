import {
  CalendarCheck,
  Image as ImageIcon,
  MessageSquareText,
  PartyPopper,
  Route,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { HOST_TOOLS_PLAN } from "@/lib/billing/plans";
import { EVENTS_LIVE } from "@/lib/events/config";

// The Host Tools as the marketing pages describe them: what each one does
// for the host, in plain English. The homepage section and /host-tools both
// read this, so they always match. Limits come from lib/billing/plans.ts;
// the dashboard's own wording lives in components/dashboard/Dashboard.tsx.
export type MarketingTool = {
  icon: LucideIcon;
  name: string;
  // One line, for the homepage.
  short: string;
  // The plain-English benefit, for the /host-tools feature cards.
  benefit: string;
  points: string[];
  comingSoon?: boolean;
};

const plan = HOST_TOOLS_PLAN;

export const MARKETING_TOOLS: MarketingTool[] = [
  {
    icon: CalendarCheck,
    name: "Cleaning Scheduler",
    short: "Cleaners booked around every check-out, automatically.",
    benefit:
      "Connect your Airbnb calendar and every check-out becomes a cleaning job. Send it to your cleaner in one click, and they confirm from their phone. No group chats, no forgotten turnovers.",
    points: [
      "Syncs with your Airbnb calendar",
      "Flags same-day turnovers",
      "Cleaners confirm or chat with you, no app needed",
    ],
  },
  {
    icon: Sparkles,
    name: "Listing Optimiser",
    short: "A sharper title, description and amenities list.",
    benefit:
      "Paste in your listing and get a sharper title, a description that sells the stay, and an amenities check, written only from the facts you give it. You choose what to copy across.",
    points: [
      "Rewrites one section at a time, or the lot",
      "Never invents features or reviews",
      `${plan.listingOptimisationsPerMonth} optimisations a month`,
    ],
  },
  {
    icon: ImageIcon,
    name: "Image Refinery",
    short: "Brighter, tidier photos in the order that books.",
    benefit:
      "Lift your photos with one-click enhancing and AI clean-ups that clear away clutter while keeping the property exactly as it is. Then get advice on the best cover photo and photo order.",
    points: [
      "One-click brightness, colour and contrast fixes",
      "AI declutter that keeps furniture and views untouched",
      `${plan.aiEnhancesPerMonth} AI enhances a month`,
    ],
  },
  {
    icon: Route,
    name: "Walkthrough Builder",
    short: "Your photos turned into a smooth video tour.",
    benefit:
      "Turn your listing photos into a smooth, drone-style video walkthrough, ready for your own booking site, YouTube or social media. No camera crew, no editing.",
    points: ["Built from the photos you already have", "Widescreen video, no editing needed", `${plan.walkthroughVideosPerMonth} videos a month`],
  },
  {
    icon: MessageSquareText,
    name: "AI Guest Replies",
    short: "Guest questions answered from your own house info.",
    benefit:
      "Wifi password at 11pm? Check-in steps? The AI answers from the house info you write, in the tone you choose, and flags anything that needs you. Approve each reply first, or let it send.",
    points: ["Answers only from your house info", "Flags complaints and anything unusual for you", "Approve first, or let it send"],
  },
  {
    icon: PartyPopper,
    name: "Event Finder",
    short: "Local events that drive demand near your property.",
    benefit:
      "See the concerts, sports, festivals and conferences near your property, with the busiest dates highlighted so you can plan your pricing and availability.",
    points: ["Events near each of your properties", "Busy dates at a glance", "Included at no extra cost"],
    comingSoon: !EVENTS_LIVE,
  },
];
