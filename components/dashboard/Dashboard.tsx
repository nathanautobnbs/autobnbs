"use client";

import { useEffect, useMemo, useState } from "react";
import {
  House,
  CalendarCheck,
  Sparkles,
  Image as ImageIcon,
  Route,
  PartyPopper,
  MessageSquareText,
  CreditCard,
  Plus,
  MapPin,
  BedDouble,
  Star,
  Clock,
  X,
  Loader2,
  Info,
  type LucideIcon,
} from "lucide-react";
import AccountMenu from "@/components/dashboard/AccountMenu";
import { PlanContext } from "@/components/dashboard/PlanContext";
import { importBrowserData } from "@/lib/accounts/importBrowserData";
import WalkthroughBuilder from "@/components/dashboard/WalkthroughBuilder";
import CleaningScheduler from "@/components/dashboard/cleaning/CleaningScheduler";
import ListingOptimiser from "@/components/dashboard/listing/ListingOptimiser";
import ImageRefinery from "@/components/dashboard/images/ImageRefinery";
import EventFinder from "@/components/dashboard/events/EventFinder";
import GuestReplies from "@/components/dashboard/guests/GuestReplies";
import Billing from "@/components/dashboard/billing/Billing";
import { GuestRepliesProvider, useGuestAlertCount } from "@/components/dashboard/guests/GuestRepliesContext";
import {
  UnreadMessagesProvider,
  useUnreadMessages,
  useUnreadTitle,
} from "@/components/dashboard/cleaning/UnreadMessages";
import { formatDate } from "@/lib/cleaning/dates";

type SectionId =
  | "properties"
  | "cleaning"
  | "listing"
  | "images"
  | "walkthrough"
  | "events"
  | "guests"
  | "billing";

const sections: { id: SectionId; label: string; icon: LucideIcon; blurb: string }[] = [
  { id: "properties", label: "Properties", icon: House, blurb: "Your connected listings at a glance." },
  { id: "cleaning", label: "Cleaning Scheduler", icon: CalendarCheck, blurb: "Auto-schedule cleaners around every check-out." },
  { id: "listing", label: "Listing Optimiser", icon: Sparkles, blurb: "Sharpen titles, descriptions and amenities to rank higher." },
  { id: "images", label: "Image Refinery", icon: ImageIcon, blurb: "Enhance and reorder listing photos for more clicks." },
  { id: "walkthrough", label: "Walkthrough Builder", icon: Route, blurb: "Turn your listing photos into a smooth AI drone-style video tour." },
  { id: "events", label: "Event Finder", icon: PartyPopper, blurb: "Spot local events that drive demand near your properties." },
  { id: "guests", label: "AI Guest Replies", icon: MessageSquareText, blurb: "Let AI answer guest questions from your house info, and flag what needs you." },
  { id: "billing", label: "Billing", icon: CreditCard, blurb: "Your Host Tools plan, usage and payment details." },
];

type Property = {
  id: number;
  name: string;
  location: string;
  bedrooms: number;
  rating: number;
  nextCheckIn: string | null; // YYYY-MM-DD
  status: "Active" | "Paused";
};

const initialProperties: Property[] = [
  {
    id: 1,
    name: "Harbour View Loft",
    location: "Lyttelton, Canterbury",
    bedrooms: 2,
    rating: 4.92,
    nextCheckIn: "2024-09-27",
    status: "Active",
  },
  {
    id: 2,
    name: "Riverside Garden Cottage",
    location: "Riccarton, Christchurch",
    bedrooms: 3,
    rating: 4.85,
    nextCheckIn: "2024-09-30",
    status: "Active",
  },
  {
    id: 3,
    name: "Alpine Retreat",
    location: "Queenstown, Otago",
    bedrooms: 4,
    rating: 4.97,
    nextCheckIn: null,
    status: "Paused",
  },
];

export default function Dashboard({
  propertyLimit,
  initialSection,
  subscribed,
}: {
  // profiles.property_limit: how many properties the plan covers.
  propertyLimit: number;
  // ?section=billing (the Stripe portal returns there).
  initialSection?: string;
  // ?subscribed=1, straight after Stripe Checkout.
  subscribed?: boolean;
}) {
  // Data saved in this browser before accounts is moved into the account
  // first, so every tool loads the full picture.
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<string | null>(
    subscribed ? "You're subscribed. Welcome to Host Tools! Your plan and invoices are under Billing." : null
  );

  useEffect(() => {
    if (subscribed) window.history.replaceState(null, "", "/dashboard");
    importBrowserData(propertyLimit)
      .then((result) => {
        if (result.status === "imported") {
          setNotice(
            result.skippedProperties > 0
              ? `We've moved the properties, cleaners and settings saved in this browser into your account. ${result.skippedProperties} ${result.skippedProperties === 1 ? "property was" : "properties were"} left out because your plan covers ${propertyLimit}. To add ${result.skippedProperties === 1 ? "it" : "them"}, raise your plan in Billing, then add ${result.skippedProperties === 1 ? "it" : "them"} in the Cleaning Scheduler.`
              : "We've moved the properties, cleaners and settings saved in this browser into your account."
          );
        }
      })
      .catch((err) => {
        console.error("Importing browser data failed:", err);
        setNotice(
          "Some data saved in this browser before accounts couldn't be moved into your account. Reload to try again."
        );
      })
      .finally(() => setReady(true));
  }, [propertyLimit, subscribed]);

  if (!ready) {
    return (
      <section className="pt-24 lg:pt-28 pb-16 bg-navy-800 min-h-screen flex items-center justify-center">
        <p className="flex items-center gap-2 text-gray-500 text-sm">
          <Loader2 size={16} className="animate-spin" /> Loading your dashboard…
        </p>
      </section>
    );
  }

  return (
    <UnreadMessagesProvider>
      <GuestRepliesProvider>
        <DashboardContent
          notice={notice}
          onDismissNotice={() => setNotice(null)}
          initialPropertyLimit={propertyLimit}
          initialSection={sections.some((s) => s.id === initialSection) ? (initialSection as SectionId) : "properties"}
        />
      </GuestRepliesProvider>
    </UnreadMessagesProvider>
  );
}

function DashboardContent({
  notice,
  onDismissNotice,
  initialPropertyLimit,
  initialSection,
}: {
  notice: string | null;
  onDismissNotice: () => void;
  initialPropertyLimit: number;
  initialSection: SectionId;
}) {
  const [active, setActive] = useState<SectionId>(initialSection);
  const [propertyLimit, setPropertyLimit] = useState(initialPropertyLimit);
  const plan = useMemo(
    () => ({ propertyLimit, setPropertyLimit, openBilling: () => setActive("billing") }),
    [propertyLimit]
  );
  const current = sections.find((s) => s.id === active)!;
  const { total: unreadMessages } = useUnreadMessages();
  const guestAlerts = useGuestAlertCount();
  useUnreadTitle(unreadMessages + guestAlerts);
  const badges: Partial<Record<SectionId, { count: number; noun: string }>> = {
    cleaning: { count: unreadMessages, noun: "message" },
    guests: { count: guestAlerts, noun: "guest message needing you" },
  };

  return (
    <section className="pt-24 lg:pt-28 pb-16 bg-navy-800 min-h-screen">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-end justify-between gap-4 flex-wrap">
          <div>
            <span className="inline-block text-gray-500 font-display font-semibold text-xs uppercase tracking-widest mb-2">
              AutoBNBs Host Tools
            </span>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-gray-900 tracking-tight">
              Dashboard
            </h1>
          </div>
          <AccountMenu />
        </div>

        {notice && (
          <div role="status" className="glass-card rounded-2xl px-5 py-4 mb-6 flex items-start gap-3 text-sm text-gray-700">
            <Info size={16} className="shrink-0 mt-0.5" />
            <p className="flex-1">{notice}</p>
            <button onClick={onDismissNotice} className="text-gray-400 hover:text-gray-900" aria-label="Dismiss">
              <X size={16} />
            </button>
          </div>
        )}

        <div className="flex flex-col lg:flex-row gap-6">
          {/* Sidebar */}
          <aside className="lg:w-64 shrink-0">
            <nav className="glass-card rounded-2xl p-3 flex lg:flex-col gap-1 overflow-x-auto">
              {sections.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => setActive(id)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium whitespace-nowrap transition-colors duration-200 text-left ${
                    active === id
                      ? "bg-gray-900 text-white"
                      : "text-gray-700 hover:bg-gold-600 hover:text-gray-900"
                  }`}
                >
                  <Icon size={18} className="shrink-0" />
                  {label}
                  {(badges[id]?.count ?? 0) > 0 && (
                    <span className="ml-auto flex items-center">
                      <span className="w-2.5 h-2.5 rounded-full bg-red-600 ring-2 ring-white" aria-hidden />
                      <span className="sr-only">
                        {badges[id]!.count} unread {badges[id]!.noun}
                        {badges[id]!.count === 1 ? "" : "s"}
                      </span>
                    </span>
                  )}
                </button>
              ))}
            </nav>
          </aside>

          {/* Main panel */}
          <PlanContext.Provider value={plan}>
            <div className="flex-1 min-w-0">
              <div className="mb-6">
                <h2 className="font-display font-bold text-2xl text-gray-900">{current.label}</h2>
                <p className="text-gray-500 text-sm mt-1">{current.blurb}</p>
              </div>

              {active === "properties" ? (
                <PropertiesPanel />
              ) : active === "cleaning" ? (
                <CleaningScheduler />
              ) : active === "listing" ? (
                <ListingOptimiser />
              ) : active === "images" ? (
                <ImageRefinery />
              ) : active === "walkthrough" ? (
                <WalkthroughBuilder />
              ) : active === "events" ? (
                <EventFinder />
              ) : active === "guests" ? (
                <GuestReplies />
              ) : active === "billing" ? (
                <Billing />
              ) : (
                <ComingSoon icon={current.icon} label={current.label} blurb={current.blurb} />
              )}
            </div>
          </PlanContext.Provider>
        </div>
      </div>
    </section>
  );
}

function PropertiesPanel() {
  const [properties, setProperties] = useState(initialProperties);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");

  const addProperty = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setProperties((prev) => [
      ...prev,
      {
        id: Date.now(),
        name: name.trim(),
        location: location.trim() || "Location not set",
        bedrooms: 1,
        rating: 0,
        nextCheckIn: null,
        status: "Paused",
      },
    ]);
    setName("");
    setLocation("");
    setAdding(false);
  };

  return (
    <>
      <div className="flex items-center justify-between mb-5">
        <p className="text-gray-600 text-sm">
          {properties.length} {properties.length === 1 ? "property" : "properties"}
        </p>
        {!adding && (
          <button
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-2 bg-gray-900 text-white font-display font-semibold text-sm px-5 py-2.5 rounded-full shadow-md hover:bg-gray-800 hover:scale-105 transition-all duration-200"
          >
            <Plus size={16} />
            Add property
          </button>
        )}
      </div>

      {adding && (
        <form
          onSubmit={addProperty}
          className="glass-card rounded-2xl p-6 mb-5 flex flex-col sm:flex-row gap-3 sm:items-end"
        >
          <label className="flex-1 text-sm">
            <span className="block text-gray-600 font-medium mb-1.5">Property name</span>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Beachside Bach"
              className="w-full rounded-xl border border-pink-200 px-4 py-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900/20"
            />
          </label>
          <label className="flex-1 text-sm">
            <span className="block text-gray-600 font-medium mb-1.5">Location</span>
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Kaikōura, Canterbury"
              className="w-full rounded-xl border border-pink-200 px-4 py-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900/20"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="submit"
              className="bg-gray-900 text-white font-display font-semibold text-sm px-5 py-2.5 rounded-full hover:bg-gray-800 transition-colors"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="p-2.5 rounded-full text-gray-500 hover:bg-gold-600 hover:text-gray-900 transition-colors"
              aria-label="Cancel"
            >
              <X size={18} />
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {properties.map((p) => (
          <div key={p.id} className="glass-card rounded-2xl p-6 flex flex-col">
            <div className="h-28 rounded-xl bg-gold-gradient mb-5 flex items-center justify-center">
              <House size={32} className="text-gray-900/40" />
            </div>
            <div className="flex items-start justify-between gap-3 mb-1">
              <h3 className="font-display font-bold text-lg text-gray-900 leading-snug">{p.name}</h3>
              <span
                className={`shrink-0 text-xs font-display font-semibold px-2.5 py-1 rounded-full ${
                  p.status === "Active" ? "bg-gray-900 text-white" : "bg-gray-900/8 text-gray-600"
                }`}
              >
                {p.status}
              </span>
            </div>
            <p className="flex items-center gap-1.5 text-gray-500 text-sm mb-4">
              <MapPin size={14} /> {p.location}
            </p>
            <div className="mt-auto pt-4 section-divider grid grid-cols-3 gap-2 text-xs text-gray-600">
              <span className="flex items-center gap-1.5">
                <BedDouble size={14} /> {p.bedrooms} bd
              </span>
              <span className="flex items-center gap-1.5">
                <Star size={14} /> {p.rating ? p.rating.toFixed(2) : "New"}
              </span>
              <span className="flex items-center gap-1.5">
                <Clock size={14} /> {p.nextCheckIn ? formatDate(p.nextCheckIn) : "—"}
              </span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function ComingSoon({ icon: Icon, label, blurb }: { icon: LucideIcon; label: string; blurb: string }) {
  return (
    <div className="glass-card rounded-2xl p-10 sm:p-14 text-center">
      <div className="w-14 h-14 rounded-2xl bg-gold-600 flex items-center justify-center mx-auto mb-5">
        <Icon size={26} className="text-gray-900" />
      </div>
      <span className="inline-block bg-gray-900 text-white font-display font-bold text-xs px-3 py-1 rounded-full tracking-wide uppercase mb-4">
        Coming soon
      </span>
      <h3 className="font-display font-bold text-xl text-gray-900 mb-2">{label}</h3>
      <p className="text-gray-500 text-sm max-w-md mx-auto">{blurb}</p>
    </div>
  );
}
