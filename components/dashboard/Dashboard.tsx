"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  House,
  CalendarCheck,
  Sparkles,
  Image as ImageIcon,
  Route,
  PartyPopper,
  MessageSquareText,
  CreditCard,
  LifeBuoy,
  Mail,
  UserRound,
  X,
  Loader2,
  Info,
  ChevronDown,
  LayoutDashboard,
  Bell,
  type LucideIcon,
} from "lucide-react";
import Overview from "@/components/dashboard/overview/Overview";
import ActivityPage from "@/components/dashboard/activity/ActivityPage";
import ActivityBell from "@/components/dashboard/activity/ActivityBell";
import { ActivityProvider } from "@/components/dashboard/activity/ActivityContext";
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
import PaymentBanner from "@/components/dashboard/billing/PaymentBanner";
import AccountSettings from "@/components/dashboard/account/AccountSettings";
import SupportDialog from "@/components/dashboard/SupportDialog";
import { GuestRepliesProvider, useGuestAlertCount } from "@/components/dashboard/guests/GuestRepliesContext";
import {
  UnreadMessagesProvider,
  useUnreadMessages,
  useUnreadTitle,
} from "@/components/dashboard/cleaning/UnreadMessages";
import PropertiesPanel from "@/components/dashboard/properties/PropertiesPanel";
import PropertyProfile from "@/components/dashboard/properties/PropertyProfile";
import PropertySwitcher from "@/components/dashboard/PropertySwitcher";
import { PropertyProvider, usePropertySelection } from "@/components/dashboard/PropertyContext";
import { propertyLabel } from "@/lib/properties/labels";
import { EVENTS_LIVE } from "@/lib/events/config";

type SectionId =
  | "overview"
  | "activity"
  | "properties"
  | "cleaning"
  | "listing"
  | "images"
  | "walkthrough"
  | "events"
  | "guests"
  | "billing"
  | "account";

// What the main panel shows: a section, or one property's profile
// (/dashboard/properties/<id>, always the property selected in the switcher).
type View = SectionId | "profile";

// `hidden`: not in the sidebar (Activity opens from the bell).
const sections: { id: SectionId; label: string; icon: LucideIcon; blurb: string; hidden?: boolean }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, blurb: "What needs you, the week ahead and how each tool is doing." },
  { id: "activity", label: "Activity", icon: Bell, blurb: "Everything that's happened across your properties, newest first.", hidden: true },
  { id: "properties", label: "Properties", icon: House, blurb: "Your properties, shared by every tool. Add, edit or remove them here." },
  { id: "cleaning", label: "Cleaning Scheduler", icon: CalendarCheck, blurb: "Auto-schedule cleaners around every check-out." },
  { id: "listing", label: "Listing Optimiser", icon: Sparkles, blurb: "Sharpen titles, descriptions and amenities to rank higher." },
  { id: "images", label: "Image Refinery", icon: ImageIcon, blurb: "Enhance and reorder listing photos for more clicks." },
  { id: "walkthrough", label: "Walkthrough Builder", icon: Route, blurb: "Turn your listing photos into a short video tour, one gently moving clip per room." },
  { id: "events", label: "Event Finder", icon: PartyPopper, blurb: "Spot local events that drive demand near your properties." },
  { id: "guests", label: "AI Guest Replies", icon: MessageSquareText, blurb: "Let AI answer guest questions from your house info, and flag what needs you." },
  { id: "billing", label: "Billing", icon: CreditCard, blurb: "Your Host Tools plan, usage and payment details." },
  { id: "account", label: "Account", icon: UserRound, blurb: "Your details, email, password, email settings, and deleting your account." },
];

// Account has its own address, /dashboard/account, and each property's
// profile /dashboard/properties/<id>; the tools share /dashboard.
const ACCOUNT_PATH = "/dashboard/account";
const PROFILE_PREFIX = "/dashboard/properties/";
const pathFor = (view: View, propertyId?: string | null) =>
  view === "account" ? ACCOUNT_PATH : view === "profile" && propertyId ? `${PROFILE_PREFIX}${propertyId}` : "/dashboard";

export default function Dashboard({
  propertyLimit,
  initialSection,
  initialPropertyId,
  subscribed,
  paymentDueBy,
  cardDeclined,
}: {
  cardDeclined?: boolean;
  // Set while a renewal payment is failing (subscription past_due): when
  // access ends, profiles.payment_due_by. Undefined when payments are fine.
  paymentDueBy?: string | null;
  // profiles.property_limit: how many properties the plan covers.
  propertyLimit: number;
  // ?section=billing (the Stripe portal returns there); "profile" for
  // /dashboard/properties/<id>.
  initialSection?: string;
  // /dashboard/properties/<id>, or ?property=<id> from a link.
  initialPropertyId?: string;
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
    if (cardDeclined) window.history.replaceState(null, "", "/dashboard?section=billing");
    importBrowserData(propertyLimit)
      .then((result) => {
        if (result.status === "imported") {
          setNotice(
            result.skippedProperties > 0
              ? `We've moved the properties, cleaners and settings saved in this browser into your account. ${result.skippedProperties} ${result.skippedProperties === 1 ? "property was" : "properties were"} left out because your plan covers ${propertyLimit}. To add ${result.skippedProperties === 1 ? "it" : "them"}, raise your plan in Billing, then add ${result.skippedProperties === 1 ? "it" : "them"} under Properties.`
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
  }, [propertyLimit, subscribed, cardDeclined]);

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
    <PropertyProvider initialPropertyId={initialPropertyId}>
      <UnreadMessagesProvider>
        <GuestRepliesProvider>
          <DashboardContent
            notice={notice}
            onDismissNotice={() => setNotice(null)}
            paymentDueBy={paymentDueBy}
            cardDeclined={cardDeclined}
            initialPropertyLimit={propertyLimit}
            initialView={
              initialSection === "profile" && initialPropertyId
                ? "profile"
                : sections.some((s) => s.id === initialSection)
                  ? (initialSection as SectionId)
                  : "overview"
            }
          />
        </GuestRepliesProvider>
      </UnreadMessagesProvider>
    </PropertyProvider>
  );
}

function DashboardContent({
  notice,
  onDismissNotice,
  paymentDueBy,
  cardDeclined,
  initialPropertyLimit,
  initialView,
}: {
  notice: string | null;
  onDismissNotice: () => void;
  paymentDueBy?: string | null;
  cardDeclined?: boolean;
  initialPropertyLimit: number;
  initialView: View;
}) {
  const { selectedId, selected, select } = usePropertySelection();
  // A profile needs a property: with "All properties" it's the list instead.
  const [view, setView] = useState<View>(initialView === "profile" && !selectedId ? "properties" : initialView);
  const active: SectionId = view === "profile" ? "properties" : view;
  const [propertyLimit, setPropertyLimit] = useState(initialPropertyLimit);
  const [supportOpen, setSupportOpen] = useState(false);

  // Keeps the address bar on /dashboard/account or a profile's address
  // while they're open, and Back/Forward moving between them and the tools.
  const setActive = useCallback((id: SectionId) => {
    setView(id);
    // A ?section= or ?property= the page opened with no longer applies.
    if (window.location.pathname !== pathFor(id) || window.location.search) {
      window.history.pushState({ section: id }, "", pathFor(id));
    }
  }, []);
  const openProfile = useCallback(
    (propertyId: string) => {
      select(propertyId);
      setView("profile");
      const path = pathFor("profile", propertyId);
      if (window.location.pathname !== path || window.location.search) window.history.pushState({ section: "profile" }, "", path);
    },
    [select]
  );
  // On a profile, the switcher changes which property it shows; "All
  // properties" goes back to the list.
  useEffect(() => {
    if (view !== "profile") return;
    if (!selectedId) {
      setView("properties");
      window.history.replaceState({ section: "properties" }, "", "/dashboard");
    } else if (window.location.pathname !== pathFor("profile", selectedId)) {
      window.history.replaceState({ section: "profile" }, "", pathFor("profile", selectedId));
    }
  }, [view, selectedId]);
  useEffect(() => {
    const onPop = () => {
      const state = window.history.state as { section?: View } | null;
      const path = window.location.pathname;
      if (path === ACCOUNT_PATH) setView("account");
      else if (path.startsWith(PROFILE_PREFIX)) {
        select(decodeURIComponent(path.slice(PROFILE_PREFIX.length)));
        setView("profile");
      } else {
        const back = state?.section;
        setView(back && back !== "account" && back !== "profile" ? back : "overview");
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [select]);
  const plan = useMemo(
    () => ({ propertyLimit, setPropertyLimit, openBilling: () => setActive("billing") }),
    [propertyLimit, setActive]
  );
  // An activity item's link, opened inside the dashboard:
  // /dashboard?section=<tool>&property=<id>, /dashboard/properties/<id> or
  // /dashboard/account. Anything else loads normally.
  const openLink = useCallback(
    (link: string) => {
      const url = new URL(link, window.location.origin);
      if (url.origin !== window.location.origin) return window.location.assign(link);
      if (url.pathname === ACCOUNT_PATH) return setActive("account");
      if (url.pathname.startsWith(PROFILE_PREFIX)) return openProfile(decodeURIComponent(url.pathname.slice(PROFILE_PREFIX.length)));
      if (url.pathname !== "/dashboard") return window.location.assign(link);
      const property = url.searchParams.get("property");
      if (property) select(property);
      const section = url.searchParams.get("section");
      setActive(sections.some((s) => s.id === section) ? (section as SectionId) : "overview");
      window.scrollTo({ top: 0 });
    },
    [setActive, openProfile, select]
  );
  const section = sections.find((s) => s.id === active)!;
  const current =
    view === "profile" && selected
      ? { ...section, label: propertyLabel(selected), blurb: "Everything for this property in one place." }
      : section;
  const { total: unreadMessages } = useUnreadMessages();
  const guestAlerts = useGuestAlertCount();
  useUnreadTitle(unreadMessages + guestAlerts);
  const badges: Badges = {
    cleaning: { count: unreadMessages, noun: "message" },
    guests: { count: guestAlerts, noun: "guest message needing you" },
  };

  return (
    <ActivityProvider openLink={openLink}>
    <section className="touch-targets pt-24 lg:pt-28 pb-16 bg-navy-800 min-h-screen">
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
          <div className="flex items-center gap-3">
            <div className="hidden lg:block w-80">
              <PropertySwitcher />
            </div>
            <ActivityBell onSeeAll={() => setActive("activity")} />
            <AccountMenu />
          </div>
        </div>

        {paymentDueBy !== undefined && <PaymentBanner dueBy={paymentDueBy} declined={cardDeclined} />}

        {notice && (
          <div role="status" className="glass-card rounded-2xl px-5 py-4 mb-6 flex items-start gap-3 text-sm text-gray-700">
            <Info size={16} className="shrink-0 mt-0.5" />
            <p className="flex-1">{notice}</p>
            <button
              onClick={onDismissNotice}
              className="-m-3 w-11 h-11 shrink-0 flex items-center justify-center text-gray-400 hover:text-gray-900"
              aria-label="Dismiss"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Phones and tablets: the current tool, opening a menu of all of them. */}
        <MobileSectionMenu active={active} onSelect={setActive} badges={badges} onSupport={() => setSupportOpen(true)} />

        <div className="flex flex-col lg:flex-row gap-6">
          {/* Sidebar (desktop) */}
          <aside className="hidden lg:block lg:w-64 shrink-0">
            <nav aria-label="Host Tools" className="glass-card rounded-2xl p-3 flex flex-col gap-1">
              <SectionLinks active={active} onSelect={setActive} badges={badges} onSupport={() => setSupportOpen(true)} />
            </nav>
          </aside>

          {/* Main panel */}
          <PlanContext.Provider value={plan}>
            <div className="flex-1 min-w-0">
              <div className="mb-6">
                <h2 className="font-display font-bold text-2xl text-gray-900">{current.label}</h2>
                <p className="text-gray-500 text-sm mt-1">{current.blurb}</p>
              </div>

              {view === "profile" && selected ? (
                <PropertyProfile key={selected.id} property={selected} onOpenTool={setActive} />
              ) : active === "overview" ? (
                <Overview paymentDueBy={paymentDueBy} onOpenTool={setActive} onSeeActivity={() => setActive("activity")} />
              ) : active === "activity" ? (
                <ActivityPage />
              ) : active === "properties" ? (
                <PropertiesPanel onOpenProfile={openProfile} />
              ) : active === "cleaning" ? (
                <CleaningScheduler />
              ) : active === "listing" ? (
                <ListingOptimiser onAddProperty={() => setActive("properties")} />
              ) : active === "images" ? (
                <ImageRefinery onAddProperty={() => setActive("properties")} />
              ) : active === "walkthrough" ? (
                <WalkthroughBuilder onAddProperty={() => setActive("properties")} />
              ) : active === "events" ? (
                EVENTS_LIVE ? (
                  <EventFinder />
                ) : (
                  <ComingSoon
                    icon={PartyPopper}
                    label="Live events from Eventfinda"
                    blurb="Soon you'll see concerts, sports, festivals and conferences near your properties, with the busiest dates highlighted so you can plan your pricing and availability. It'll be part of your plan at no extra cost."
                  />
                )
              ) : active === "guests" ? (
                <GuestReplies />
              ) : active === "billing" ? (
                <Billing />
              ) : active === "account" ? (
                <AccountSettings />
              ) : (
                <ComingSoon icon={current.icon} label={current.label} blurb={current.blurb} />
              )}
            </div>
          </PlanContext.Provider>
        </div>
      </div>
      {supportOpen && <SupportDialog onClose={() => setSupportOpen(false)} />}
    </section>
    </ActivityProvider>
  );
}

type Badges = Partial<Record<SectionId, { count: number; noun: string }>>;

// The tools, Account, Help and Contact support, for the desktop sidebar and
// the mobile menu.
function SectionLinks({
  active,
  onSelect,
  badges,
  onSupport,
}: {
  active: SectionId;
  onSelect: (id: SectionId) => void;
  badges: Badges;
  onSupport: () => void;
}) {
  return (
    <>
      {sections.filter((s) => !s.hidden).map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          onClick={() => onSelect(id)}
          aria-current={active === id ? "page" : undefined}
          className={`flex items-center gap-3 px-4 min-h-12 lg:min-h-11 rounded-xl text-sm font-medium whitespace-nowrap transition-colors duration-200 text-left ${
            active === id ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gold-600 hover:text-gray-900"
          }`}
        >
          <Icon size={18} className="shrink-0" />
          {label}
          {id === "events" && !EVENTS_LIVE && (
            <span
              className={`ml-auto text-xs lg:text-[10px] font-display font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full ${
                active === id ? "bg-white/20 text-white" : "bg-gray-900/8 text-gray-500"
              }`}
            >
              Soon
            </span>
          )}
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
      <Link
        href="/help"
        className="flex items-center gap-3 px-4 min-h-12 lg:min-h-11 rounded-xl text-sm font-medium whitespace-nowrap transition-colors duration-200 text-gray-700 hover:bg-gold-600 hover:text-gray-900 mt-1 lg:mt-2 border-t border-gray-900/10 rounded-t-none"
      >
        <LifeBuoy size={18} className="shrink-0" />
        Help
      </Link>
      <button
        type="button"
        onClick={onSupport}
        className="flex items-center gap-3 px-4 min-h-12 lg:min-h-11 rounded-xl text-sm font-medium whitespace-nowrap transition-colors duration-200 text-left text-gray-700 hover:bg-gold-600 hover:text-gray-900"
      >
        <Mail size={18} className="shrink-0" />
        Contact support
      </button>
    </>
  );
}

// Below lg: a bar under the site header (it stays in view while scrolling)
// showing the current tool. Tapping it opens the full list.
function MobileSectionMenu({
  active,
  onSelect,
  badges,
  onSupport,
}: {
  active: SectionId;
  onSelect: (id: SectionId) => void;
  badges: Badges;
  onSupport: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = sections.find((s) => s.id === active)!;
  const CurrentIcon = current.icon;
  // A dot on the closed menu when another tool has something unread.
  const elsewhere = Object.entries(badges).some(([id, b]) => id !== active && (b?.count ?? 0) > 0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <div ref={ref} className="lg:hidden sticky top-16 z-30 -mx-4 sm:-mx-6 px-4 sm:px-6 py-2 mb-4 bg-navy-800/95 backdrop-blur space-y-2">
      <PropertySwitcher />
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="dashboard-menu"
        className="w-full glass-card rounded-2xl min-h-12 px-4 flex items-center gap-3 text-left text-gray-900"
      >
        <CurrentIcon size={18} className="shrink-0" />
        <span className="flex-1 min-w-0">
          <span className="block text-xs text-gray-500 leading-tight">Tool</span>
          <span className="block font-display font-semibold text-sm truncate">{current.label}</span>
        </span>
        {elsewhere && (
          <span className="flex items-center">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600 ring-2 ring-white" aria-hidden />
            <span className="sr-only">Unread messages in another tool</span>
          </span>
        )}
        <span className="text-xs font-medium text-gray-500">{open ? "Close" : "All tools"}</span>
        <ChevronDown size={18} className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <nav
          id="dashboard-menu"
          aria-label="Host Tools"
          className="mt-2 glass-card rounded-2xl p-2 flex flex-col gap-0.5 max-h-[calc(100dvh-9rem)] overflow-y-auto shadow-xl"
        >
          <SectionLinks
            active={active}
            badges={badges}
            onSelect={(id) => {
              onSelect(id);
              setOpen(false);
              window.scrollTo({ top: 0 });
            }}
            onSupport={() => {
              setOpen(false);
              onSupport();
            }}
          />
        </nav>
      )}
    </div>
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
