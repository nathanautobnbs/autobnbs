"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  House,
  CalendarCheck,
  CalendarDays,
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
  LogOut,
  Menu,
  LayoutDashboard,
  Bell,
  BarChart3,
  Newspaper,
  type LucideIcon,
} from "lucide-react";
import Overview from "@/components/dashboard/overview/Overview";
import ActivityPage from "@/components/dashboard/activity/ActivityPage";
import ActivityBell from "@/components/dashboard/activity/ActivityBell";
import { ActivityProvider } from "@/components/dashboard/activity/ActivityContext";
import { UserMenu, useAccount } from "@/components/dashboard/AccountMenu";
import { PlanContext } from "@/components/dashboard/PlanContext";
import { importBrowserData } from "@/lib/accounts/importBrowserData";
import WalkthroughBuilder from "@/components/dashboard/WalkthroughBuilder";
import CleaningScheduler from "@/components/dashboard/cleaning/CleaningScheduler";
import { cleanOfLink, requestOpenClean } from "@/components/dashboard/cleaning/cleanEvents";
import ListingOptimiser from "@/components/dashboard/listing/ListingOptimiser";
import ImageRefinery from "@/components/dashboard/images/ImageRefinery";
import EventFinder from "@/components/dashboard/events/EventFinder";
import GuestReplies from "@/components/dashboard/guests/GuestReplies";
import ReportsPage from "@/components/dashboard/reports/ReportsPage";
import NewsletterPage, { useNewsletterUnread } from "@/components/dashboard/newsletter/NewsletterPage";
import Billing from "@/components/dashboard/billing/Billing";
import PaymentBanner from "@/components/dashboard/billing/PaymentBanner";
import AccountSettings from "@/components/dashboard/account/AccountSettings";
import SupportDialog from "@/components/dashboard/SupportDialog";
import { OPEN_SUPPORT_EVENT } from "@/components/help/HelpChat";
import { GuestRepliesProvider, useGuestAlertCount, useGuestRepliesLive } from "@/components/dashboard/guests/GuestRepliesContext";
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
import { dashboardPath, withoutDemoPrefix } from "@/lib/dashboardPath";

type SectionId =
  | "overview"
  | "activity"
  | "properties"
  | "cleaning"
  | "calendar"
  | "listing"
  | "images"
  | "walkthrough"
  | "events"
  | "guests"
  | "reports"
  | "newsletter"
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
  // The Cleaning Scheduler's Calendar tab, with its own sidebar link.
  { id: "calendar", label: "Calendar", icon: CalendarDays, blurb: "Every stay, blocked date and clean, by week or month." },
  { id: "listing", label: "Listing Optimiser", icon: Sparkles, blurb: "Sharpen titles, descriptions and amenities to rank higher." },
  { id: "images", label: "Image Refinery", icon: ImageIcon, blurb: "Enhance and reorder listing photos for more clicks." },
  { id: "walkthrough", label: "Walkthrough Builder", icon: Route, blurb: "Turn your listing photos into a short video tour, one gently moving clip per room." },
  { id: "events", label: "Event Finder", icon: PartyPopper, blurb: "Spot local events that drive demand near your properties." },
  { id: "guests", label: "AI Guest Replies", icon: MessageSquareText, blurb: "AI drafts replies to guest questions from your house info, and flags what needs you." },
  { id: "reports", label: "Reports", icon: BarChart3, blurb: "How your properties are doing, month by month." },
  { id: "newsletter", label: "Newsletter", icon: Newspaper, blurb: "Hosting tips, platform changes and what's new in Host Tools, newest first." },
  { id: "billing", label: "Billing", icon: CreditCard, blurb: "Your Host Tools plan, usage and payment details." },
  { id: "account", label: "Account", icon: UserRound, blurb: "Your details, email, password, email settings, and deleting your account." },
];

// Account has its own address, /dashboard/account, and each property's
// profile /dashboard/properties/<id>; the tools are /dashboard?section=<id>
// (Overview just /dashboard), so a reload stays on the same page. In the
// demo every address is under /demo/dashboard instead (lib/dashboardPath).
const ACCOUNT_PATH = "/dashboard/account";
const PROFILE_PREFIX = "/dashboard/properties/";
const pathFor = (view: View, propertyId?: string | null) =>
  dashboardPath(
    view === "account"
      ? ACCOUNT_PATH
      : view === "profile" && propertyId
        ? `${PROFILE_PREFIX}${propertyId}`
        : view === "overview"
          ? "/dashboard"
          : `/dashboard?section=${view}`
  );
const here = () => window.location.pathname + window.location.search;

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
    if (subscribed) window.history.replaceState(null, "", dashboardPath("/dashboard"));
    if (cardDeclined) window.history.replaceState(null, "", dashboardPath("/dashboard?section=billing"));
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
      <section className="pt-16 lg:pt-20 bg-gray-50 min-h-screen flex items-center justify-center">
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
            linkedProperty={!!initialPropertyId}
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
  linkedProperty,
}: {
  notice: string | null;
  onDismissNotice: () => void;
  paymentDueBy?: string | null;
  cardDeclined?: boolean;
  initialPropertyLimit: number;
  initialView: View;
  // The page was opened for one property (?property= or a property's page).
  linkedProperty: boolean;
}) {
  const { selectedId, selected, select } = usePropertySelection();
  // A profile needs a property: with "All properties" it's the list instead.
  const [view, setView] = useState<View>(initialView === "profile" && !selectedId ? "properties" : initialView);
  const active: SectionId = view === "profile" ? "properties" : view;
  const [propertyLimit, setPropertyLimit] = useState(initialPropertyLimit);
  const [supportOpen, setSupportOpen] = useState(false);
  // The help chat's "Contact support" button (components/help/HelpChat.tsx).
  useEffect(() => {
    const open = () => setSupportOpen(true);
    window.addEventListener(OPEN_SUPPORT_EVENT, open);
    return () => window.removeEventListener(OPEN_SUPPORT_EVENT, open);
  }, []);
  const [menuOpen, setMenuOpen] = useState(false);
  // Whether the next tool opened should stay on the selected property (from
  // a property's page or a link for one property) rather than its default.
  const keepProperty = useRef(linkedProperty);
  const openFromMenu = (id: SectionId) => {
    keepProperty.current = false;
    setActive(id);
  };

  // Keeps the address bar on /dashboard/account or a profile's address
  // while they're open, and Back/Forward moving between them and the tools.
  const setActive = useCallback((id: SectionId) => {
    setView(id);
    // A ?property= (or anything else) the page opened with no longer applies.
    if (here() !== pathFor(id)) window.history.pushState({ section: id }, "", pathFor(id));
  }, []);
  const openProfile = useCallback(
    (propertyId: string) => {
      select(propertyId);
      setView("profile");
      const path = pathFor("profile", propertyId);
      if (here() !== path) window.history.pushState({ section: "profile" }, "", path);
    },
    [select]
  );
  // On a profile, the switcher changes which property it shows; "All
  // properties" goes back to the list.
  useEffect(() => {
    if (view !== "profile") return;
    if (!selectedId) {
      setView("properties");
      window.history.replaceState({ section: "properties" }, "", pathFor("properties"));
    } else if (here() !== pathFor("profile", selectedId)) {
      window.history.replaceState({ section: "profile" }, "", pathFor("profile", selectedId));
    }
  }, [view, selectedId]);
  useEffect(() => {
    const onPop = () => {
      const state = window.history.state as { section?: View } | null;
      const path = withoutDemoPrefix(window.location.pathname);
      const fromUrl = new URLSearchParams(window.location.search).get("section");
      if (path === ACCOUNT_PATH) setView("account");
      else if (path.startsWith(PROFILE_PREFIX)) {
        select(decodeURIComponent(path.slice(PROFILE_PREFIX.length)));
        setView("profile");
      } else {
        const back = sections.some((s) => s.id === fromUrl) ? (fromUrl as View) : state?.section;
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
      // The demo's links are the real dashboard's addresses: read them the same.
      const path = withoutDemoPrefix(url.pathname);
      if (path === ACCOUNT_PATH) return setActive("account");
      if (path.startsWith(PROFILE_PREFIX)) return openProfile(decodeURIComponent(path.slice(PROFILE_PREFIX.length)));
      if (path !== "/dashboard") return window.location.assign(dashboardPath(link));
      const property = url.searchParams.get("property");
      if (property) select(property);
      keepProperty.current = !!property;
      const section = url.searchParams.get("section");
      // One clean (a notification about it): open its panel.
      const clean = cleanOfLink(url);
      if (clean && (section === "cleaning" || section === "calendar")) requestOpenClean(clean);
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
  const guestRepliesLive = useGuestRepliesLive();
  const newsletterUnread = useNewsletterUnread();
  useUnreadTitle(unreadMessages + guestAlerts);
  const badges: Badges = {
    cleaning: { count: unreadMessages, noun: "message" },
    guests: { count: guestAlerts, noun: "guest message needing you" },
    newsletter: { count: newsletterUnread ? 1 : 0, noun: "newsletter issue" },
  };

  return (
    <ActivityProvider openLink={openLink}>
      {/* Under the site's fixed header (h-16, lg:h-20): the full browser width. */}
      <div className="touch-targets min-h-screen bg-gray-50 pt-16 lg:pt-20">
       <div className="mx-auto max-w-[1800px] lg:flex">
        {/* Sidebar: sticky just below the header on wide screens. */}
        <aside className="hidden lg:flex sticky top-20 h-[calc(100vh-5rem)] w-60 shrink-0 flex-col border-r border-gray-200 bg-white">
          <Sidebar active={active} onSelect={openFromMenu} badges={badges} onSupport={() => setSupportOpen(true)} />
        </aside>

        {/* Phones and tablets: the same sidebar, sliding in from the menu button. */}
        {menuOpen && (
          <div className="lg:hidden fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Menu">
            <button type="button" className="absolute inset-0 bg-gray-900/30 touch-exempt" aria-label="Close menu" onClick={() => setMenuOpen(false)} />
            <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] flex flex-col bg-white shadow-xl">
              <Sidebar
                active={active}
                badges={badges}
                onClose={() => setMenuOpen(false)}
                onSelect={(id) => {
                  openFromMenu(id);
                  setMenuOpen(false);
                  window.scrollTo({ top: 0 });
                }}
                onSupport={() => {
                  setMenuOpen(false);
                  setSupportOpen(true);
                }}
              />
            </aside>
          </div>
        )}

        <div className="flex-1 min-w-0">
        {/* Top bar */}
        <header className="sticky top-16 lg:top-20 z-20 h-16 border-b border-gray-200 bg-white/95 backdrop-blur flex items-center gap-2 sm:gap-3 px-4 sm:px-6 lg:px-10">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="lg:hidden -ml-2 w-11 h-11 flex items-center justify-center rounded-xl text-gray-900 hover:bg-gray-100 relative"
            aria-label="Open menu"
          >
            <Menu size={20} />
            {Object.values(badges).some((b) => (b?.count ?? 0) > 0) && (
              <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-red-600 ring-2 ring-white" aria-hidden />
            )}
          </button>
          <h1 className="min-w-0 flex-1 font-display font-bold text-lg sm:text-xl text-gray-900 truncate">{current.label}</h1>
          <div className="hidden md:block w-64 xl:w-80">
            <PropertySwitcher compact />
          </div>
          <ActivityBell onSeeAll={() => setActive("activity")} />
          <UserMenu onAccount={() => setActive("account")} />
        </header>

        <PlanContext.Provider value={plan}>
          <div data-dashboard-panel className="px-4 sm:px-6 lg:px-10 py-6 lg:py-8">
            {/* Below md the switcher sits above the content instead. */}
            <div className="md:hidden mb-4">
              <PropertySwitcher compact />
            </div>

            {paymentDueBy !== undefined && <PaymentBanner dueBy={paymentDueBy} declined={cardDeclined} />}

            {notice && (
              <div role="status" className="rounded-2xl border border-gray-200 bg-white px-5 py-4 mb-6 flex items-start gap-3 text-sm text-gray-700">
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

            {view !== "overview" && view !== "properties" && view !== "cleaning" && view !== "calendar" && view !== "reports" && <p className="text-gray-500 text-sm -mt-1 mb-6">{current.blurb}</p>}

            {view === "profile" && selected ? (
              <PropertyProfile
                key={selected.id}
                property={selected}
                onOpenTool={(tool) => {
                  keepProperty.current = true;
                  setActive(tool);
                }}
                onDeleted={() => setActive("properties")}
              />
            ) : active === "overview" ? (
              <Overview paymentDueBy={paymentDueBy} onOpenTool={setActive} onSeeActivity={() => setActive("activity")} />
            ) : active === "activity" ? (
              <ActivityPage />
            ) : active === "properties" ? (
              <PropertiesPanel onOpenProfile={openProfile} />
            ) : active === "cleaning" || active === "calendar" ? (
              <CleaningScheduler
                keepProperty={keepProperty}
                view={active === "calendar" ? "calendar" : "schedule"}
                onView={(v) => setActive(v === "calendar" ? "calendar" : "cleaning")}
              />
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
              guestRepliesLive ? (
                <GuestReplies />
              ) : (
                <ComingSoon
                  icon={MessageSquareText}
                  label="AI Guest Replies"
                  blurb="Soon the AI will draft replies to everyday guest questions from your house info, and flag anything that needs you. There's nothing to set up yet. It'll be part of your plan at no extra cost."
                />
              )
            ) : active === "reports" ? (
              <ReportsPage
                onSetRate={(propertyId) => {
                  if (!propertyId) return setActive("properties");
                  openProfile(propertyId);
                  window.setTimeout(() => document.getElementById("income")?.scrollIntoView({ block: "start" }), 300);
                }}
              />
            ) : active === "newsletter" ? (
              <NewsletterPage />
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
      </div>
    </ActivityProvider>
  );
}

type Badges = Partial<Record<SectionId, { count: number; noun: string }>>;

// The sidebar: logo, the tools and Billing, then Help, Contact support,
// Account and Log out at the bottom. Fixed on wide screens; the phone menu.
function Sidebar({
  active,
  onSelect,
  badges,
  onSupport,
  onClose,
}: {
  active: SectionId;
  onSelect: (id: SectionId) => void;
  badges: Badges;
  onSupport: () => void;
  onClose?: () => void;
}) {
  const guestRepliesLive = useGuestRepliesLive();
  const { signOut, signingOut } = useAccount();
  const item = (on: boolean) =>
    `w-full flex items-center gap-3 px-3 min-h-11 rounded-xl text-sm font-medium whitespace-nowrap text-left transition-colors ${
      on ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gray-100 hover:text-gray-900"
    }`;
  const link = (id: SectionId) => {
    const s = sections.find((x) => x.id === id)!;
    const Icon = s.icon;
    const badge = badges[id];
    return (
      <button key={id} type="button" onClick={() => onSelect(id)} aria-current={active === id ? "page" : undefined} className={item(active === id)}>
        <Icon size={18} className="shrink-0" />
        <span className="flex-1 truncate">{s.label}</span>
        {((id === "events" && !EVENTS_LIVE) || (id === "guests" && !guestRepliesLive)) && (
          <span className={`text-[10px] font-display font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full ${active === id ? "bg-white/20 text-white" : "bg-gray-900/8 text-gray-500"}`}>
            Soon
          </span>
        )}
        {(badge?.count ?? 0) > 0 && (
          <span className="flex items-center">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600 ring-2 ring-white" aria-hidden />
            <span className="sr-only">
              {badge!.count} unread {badge!.noun}
              {badge!.count === 1 ? "" : "s"}
            </span>
          </span>
        )}
      </button>
    );
  };

  return (
    <>
      {/* No logo: the site header above has it. The phone menu gets a close button. */}
      {onClose && (
        <div className="h-16 shrink-0 flex items-center justify-between px-5 border-b border-gray-100">
          <span className="font-display font-bold text-gray-900">Menu</span>
          <button type="button" onClick={onClose} className="-mr-2 w-11 h-11 flex items-center justify-center rounded-xl text-gray-500 hover:bg-gray-100" aria-label="Close menu">
            <X size={20} />
          </button>
        </div>
      )}
      <nav aria-label="Host Tools" className="flex-1 overflow-y-auto px-3 py-4 flex flex-col gap-0.5">
        {sections.filter((s) => !s.hidden && s.id !== "account" && s.id !== "billing").map((s) => link(s.id))}
        <div className="my-2 border-t border-gray-100" />
        {link("billing")}
      </nav>
      <div className="shrink-0 px-3 py-3 border-t border-gray-100 flex flex-col gap-0.5">
        <Link href="/help" className={item(false)}>
          <LifeBuoy size={18} className="shrink-0" /> Help
        </Link>
        <button type="button" onClick={onSupport} className={item(false)}>
          <Mail size={18} className="shrink-0" /> Contact support
        </button>
        {link("account")}
        <button type="button" onClick={signOut} disabled={signingOut} className={`${item(false)} disabled:opacity-60`}>
          <LogOut size={18} className="shrink-0" /> {signingOut ? "Logging out…" : "Log out"}
        </button>
      </div>
    </>
  );
}

function ComingSoon({ icon: Icon, label, blurb }: { icon: LucideIcon; label: string; blurb: string }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-10 sm:p-14 text-center">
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
