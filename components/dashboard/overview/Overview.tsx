"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  CircleDashed,
  CreditCard,
  Gauge,
  Image as ImageIcon,
  LogIn,
  LogOut,
  MessageSquareText,
  PartyPopper,
  Route,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { cleaningRepository } from "@/lib/cleaning/repository";
import { cleaningAlerts } from "@/lib/cleaning/jobs";
import { addDays, formatDate, formatTime, todayISO } from "@/lib/cleaning/dates";
import type { CleaningData, CleaningJob } from "@/lib/cleaning/types";
import { usageRepository, type MetricUsage, type UsageMetric } from "@/lib/billing/usage";
import { USAGE_METRICS, USAGE_METRIC_IDS, formatCount } from "@/lib/billing/usageLimits";
import { formatDueDate } from "@/lib/billing/paymentDates";
import { formatPrice, gstLabel } from "@/lib/billing/plans";
import { EVENTS_LIVE } from "@/lib/events/config";
import { searchEvents } from "@/lib/events/source";
import type { LocalEvent } from "@/lib/events/types";
import { useGuestReplies } from "../guests/GuestRepliesContext";
import { usePropertySelection } from "../PropertyContext";
import { sectionHeading } from "../cleaning/ui";
import { useActivity } from "../activity/ActivityContext";
import ActivityItemRow from "../activity/ActivityItemRow";

// The dashboard's home: what needs the host, the week ahead, and how each
// tool is doing, for the property chosen in the switcher (or all of them).

export type ToolId = "properties" | "cleaning" | "listing" | "images" | "walkthrough" | "events" | "guests" | "billing";

type Plan = { properties: number; slots: number; monthlyTotal: number; nextBillingDate: string | null; status: string } | null;

const DAYS_AHEAD = 7;

export default function Overview({
  paymentDueBy,
  onOpenTool,
  onSeeActivity,
}: {
  paymentDueBy?: string | null;
  onOpenTool: (tool: ToolId) => void;
  onSeeActivity: () => void;
}) {
  const { properties, selectedId, selected } = usePropertySelection();
  const [data, setData] = useState<CleaningData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [usage, setUsage] = useState<Record<UsageMetric, MetricUsage> | null>(null);
  const [plan, setPlan] = useState<Plan | undefined>(undefined);

  useEffect(() => {
    cleaningRepository
      .load()
      .then(setData)
      .catch(() => setLoadFailed(true));
    usageRepository.load().then(setUsage).catch(() => {});
    fetch("/api/billing/subscription", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { subscription: null }))
      .then((b) => setPlan(b.subscription ?? null))
      .catch(() => setPlan(null));
  }, []);

  const inScope = (propertyId: string | null | undefined) => !selectedId || propertyId === selectedId;
  const names = useMemo(() => Object.fromEntries(properties.map((p) => [p.id, p.name])), [properties]);

  if (properties.length === 0) {
    return (
      <div className="space-y-6">
        <GettingStarted data={data} onOpenTool={onOpenTool} />
        <QuickLinks onOpenTool={onOpenTool} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <NeedsAttention data={data} paymentDueBy={paymentDueBy} inScope={inScope} onOpenTool={onOpenTool} />
      <GettingStarted data={data} onOpenTool={onOpenTool} />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        <NextDays data={data} failed={loadFailed} inScope={inScope} showProperty={!selectedId} names={names} onOpenTool={onOpenTool} />
        <div className="space-y-6">
          <GuestStatus onOpenTool={onOpenTool} />
          {EVENTS_LIVE && <EventsNearby location={(selected ?? properties.find((p) => p.address))?.address ?? ""} label={selected ? null : (properties.find((p) => p.address)?.name ?? null)} onOpenTool={onOpenTool} />}
        </div>
        <UsageAndPlan usage={usage} plan={plan} onOpenTool={onOpenTool} />
        <RecentActivity propertyId={selectedId} names={names} onSeeActivity={onSeeActivity} />
      </div>

      <QuickLinks onOpenTool={onOpenTool} />
    </div>
  );
}

// ---------- Building blocks ----------

function Card({ title, icon: Icon, action, children }: { title: string; icon: LucideIcon; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="glass-card rounded-2xl p-5 sm:p-6 min-w-0">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className={`${sectionHeading} flex items-center gap-2`}>
          <Icon size={18} className="shrink-0" /> {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function OpenLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="shrink-0 -my-2 min-h-11 px-2 text-xs font-display font-semibold text-gray-600 hover:text-gray-900 hover:underline">
      {label} →
    </button>
  );
}

const Muted = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-gray-500">{children}</p>;
const Loading = () => <Muted>Loading…</Muted>;

// ---------- Getting started ----------

function GettingStarted({ data, onOpenTool }: { data: CleaningData | null; onOpenTool: (t: ToolId) => void }) {
  const { properties } = usePropertySelection();
  const steps: { done: boolean; label: string; blurb: string; tool: ToolId }[] = [
    { done: properties.length > 0, label: "Add your property", blurb: "Its name and address. Every tool works from it.", tool: "properties" },
    {
      done: properties.some((p) => p.icalUrl),
      label: "Add your Airbnb calendar link (iCal)",
      blurb: "So every check-out becomes a clean automatically.",
      tool: "properties",
    },
    { done: (data?.cleaners.length ?? 0) > 0, label: "Add your cleaner", blurb: "Then send each clean to them in one click.", tool: "cleaning" },
  ];
  if (data === null && properties.length > 0) return null;
  if (steps.every((s) => s.done)) return null;
  const next = steps.find((s) => !s.done)!;
  return (
    <section className="glass-card rounded-2xl p-5 sm:p-6">
      <h3 className={sectionHeading}>Get started</h3>
      <p className="text-sm text-gray-500 mt-1">Three steps and the dashboard fills itself in.</p>
      <ol className="mt-4 space-y-3">
        {steps.map((s, i) => (
          <li key={s.label} className="flex items-start gap-3">
            {s.done ? <CheckCircle2 size={20} className="shrink-0 text-green-700" /> : <CircleDashed size={20} className="shrink-0 text-gray-400" />}
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-medium ${s.done ? "text-gray-500 line-through" : "text-gray-900"}`}>
                {i + 1}. {s.label}
              </p>
              {!s.done && <p className="text-xs text-gray-500 mt-0.5">{s.blurb}</p>}
            </div>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() => onOpenTool(next.tool)}
        className="mt-5 inline-flex items-center gap-2 bg-gray-900 text-white font-display font-semibold text-sm px-5 min-h-11 rounded-full hover:bg-gray-800"
      >
        {next.label} <ArrowRight size={16} />
      </button>
    </section>
  );
}

// ---------- Needs attention ----------

function NeedsAttention({
  data,
  paymentDueBy,
  inScope,
  onOpenTool,
}: {
  data: CleaningData | null;
  paymentDueBy?: string | null;
  inScope: (id: string | null | undefined) => boolean;
  onOpenTool: (t: ToolId) => void;
}) {
  const items = useMemo(() => {
    const list: { key: string; message: string; tool: ToolId; danger: boolean }[] = [];
    if (paymentDueBy !== undefined) {
      list.push({
        key: "payment",
        message: paymentDueBy
          ? `Your payment didn't go through. Update your card by ${formatDueDate(paymentDueBy)} to keep Host Tools.`
          : "Your payment didn't go through. Update your card to keep Host Tools.",
        tool: "billing",
        danger: true,
      });
    }
    if (data) {
      for (const a of cleaningAlerts({ jobs: data.jobs, properties: data.properties, cleaners: data.cleaners, bookings: data.bookings })) {
        if (inScope(a.propertyId)) list.push({ key: a.key, message: a.message, tool: "cleaning", danger: a.severity === "danger" });
      }
      for (const n of data.notices) {
        if (inScope(n.propertyId)) list.push({ key: `notice:${n.id}`, message: n.message, tool: "cleaning", danger: false });
      }
    }
    return list;
  }, [data, paymentDueBy, inScope]);

  if (items.length === 0) return null;
  const shown = items.slice(0, 6);
  return (
    <section className="rounded-2xl border border-red-200 bg-red-50/70 p-5 sm:p-6" aria-labelledby="needs-attention">
      <h3 id="needs-attention" className="font-display font-bold text-lg text-red-900 flex items-center gap-2">
        <AlertTriangle size={18} /> Needs attention
      </h3>
      <ul className="mt-3 space-y-2">
        {shown.map((i) => (
          <li key={i.key}>
            <button
              type="button"
              onClick={() => onOpenTool(i.tool)}
              className="w-full text-left flex items-start gap-2 rounded-xl bg-white/80 border border-red-100 px-3 py-2.5 text-sm text-gray-900 hover:bg-white"
            >
              <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${i.danger ? "bg-red-600" : "bg-amber-500"}`} aria-hidden />
              <span className="flex-1 min-w-0 break-words">{i.message}</span>
              <ArrowRight size={15} className="shrink-0 mt-0.5 text-gray-400" />
            </button>
          </li>
        ))}
      </ul>
      {items.length > shown.length && (
        <p className="mt-2 text-xs text-red-900">
          And {items.length - shown.length} more in the{" "}
          <button type="button" onClick={() => onOpenTool("cleaning")} className="underline">
            Cleaning Scheduler
          </button>
          .
        </p>
      )}
    </section>
  );
}

// ---------- Next 7 days ----------

type Entry = { key: string; date: string; order: number; icon: LucideIcon; text: string; status?: { label: string; tone: string }; propertyId: string };

function cleanerStatus(job: CleaningJob, cleaners: Record<string, string>): { label: string; tone: string } {
  const who = job.sentCleanerId ? cleaners[job.sentCleanerId] : job.cleanerId ? cleaners[job.cleanerId] : undefined;
  if (job.confirmStatus === "confirmed") return { label: `${who ?? "Cleaner"} confirmed`, tone: "bg-green-100 text-green-900" };
  if (job.confirmStatus === "declined") return { label: `${who ?? "Cleaner"} declined`, tone: "bg-red-100 text-red-900" };
  if (job.confirmStatus === "no_response") return { label: `No reply from ${who ?? "cleaner"}`, tone: "bg-red-100 text-red-900" };
  if (job.sentAt) return { label: `Sent to ${who ?? "cleaner"}`, tone: "bg-amber-100 text-amber-900" };
  if (job.cleanerId) return { label: `${who ?? "Cleaner"}, not sent`, tone: "bg-amber-100 text-amber-900" };
  return { label: "No cleaner", tone: "bg-red-100 text-red-900" };
}

function NextDays({
  data,
  failed,
  inScope,
  showProperty,
  names,
  onOpenTool,
}: {
  data: CleaningData | null;
  failed: boolean;
  inScope: (id: string) => boolean;
  showProperty: boolean;
  names: Record<string, string>;
  onOpenTool: (t: ToolId) => void;
}) {
  const days = useMemo(() => {
    if (!data) return null;
    const today = todayISO();
    const last = addDays(today, DAYS_AHEAD - 1);
    const within = (d: string) => d >= today && d <= last;
    const cleaners = Object.fromEntries(data.cleaners.map((c) => [c.id, c.name]));
    const props = Object.fromEntries(data.properties.map((p) => [p.id, p]));
    const entries: Entry[] = [];
    for (const [pid, list] of Object.entries(data.bookings)) {
      if (!inScope(pid) || !props[pid]) continue;
      for (const b of list) {
        if (b.kind !== "reserved") continue;
        if (within(b.end)) entries.push({ key: `out:${pid}:${b.uid}`, date: b.end, order: 0, icon: LogOut, text: `Check-out ${formatTime(props[pid].checkoutTime)}`, propertyId: pid });
        if (within(b.start)) entries.push({ key: `in:${pid}:${b.uid}`, date: b.start, order: 2, icon: LogIn, text: `Check-in ${formatTime(props[pid].checkinTime)}`, propertyId: pid });
      }
    }
    for (const j of data.jobs) {
      if (j.status !== "scheduled" || !within(j.date) || !inScope(j.propertyId)) continue;
      entries.push({ key: `clean:${j.id}`, date: j.date, order: 1, icon: CalendarCheck, text: `Clean ${formatTime(j.time)}`, status: cleanerStatus(j, cleaners), propertyId: j.propertyId });
    }
    entries.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
    const byDay = new Map<string, Entry[]>();
    for (const e of entries) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
    return Array.from(byDay.entries());
  }, [data, inScope]);

  return (
    <Card title="Next 7 days" icon={CalendarCheck} action={<OpenLink label="Cleaning Scheduler" onClick={() => onOpenTool("cleaning")} />}>
      {days === null ? (
        failed ? <Muted>Couldn&apos;t load your cleans. Reload the page to try again.</Muted> : <Loading />
      ) : days.length === 0 ? (
        <Muted>No check-ins, check-outs or cleans in the next 7 days.</Muted>
      ) : (
        <ol className="space-y-4">
          {days.map(([date, entries]) => (
            <li key={date}>
              <p className="text-xs font-display font-semibold uppercase tracking-wide text-gray-500">
                {date === todayISO() ? "Today" : formatDate(date).replace(/ \d{4}$/, "")}
              </p>
              <ul className="mt-1.5 space-y-1.5">
                {entries.map((e) => (
                  <li key={e.key} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <e.icon size={15} className="shrink-0 text-gray-500" />
                    <span className="text-gray-900">{e.text}</span>
                    {showProperty && <span className="text-gray-500 truncate">· {names[e.propertyId]}</span>}
                    {e.status && <span className={`text-[11px] font-semibold px-1.5 py-0.5 rounded ${e.status.tone}`}>{e.status.label}</span>}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

// ---------- AI Guest Replies ----------

function GuestStatus({ onOpenTool }: { onOpenTool: (t: ToolId) => void }) {
  const { snapshot, settings } = useGuestReplies();
  const { properties, selectedId } = usePropertySelection();
  const shown = properties.filter((p) => !selectedId || p.id === selectedId);
  return (
    <Card title="AI Guest Replies" icon={MessageSquareText} action={<OpenLink label="Guest inbox" onClick={() => onOpenTool("guests")} />}>
      {!snapshot ? (
        <Loading />
      ) : (
        <ul className="space-y-2.5">
          {shown.slice(0, 5).map((p) => {
            const connected = snapshot.connections[p.id] === "connected";
            const waiting =
              snapshot.conversations.filter((c) => c.propertyId === p.id && (c.flag || c.draft)).length +
              snapshot.unanswered.filter((q) => q.propertyId === p.id).length;
            const autoReply = settings[p.id]?.autoReply;
            const status = !connected
              ? { label: "Not connected", tone: "bg-gray-900/8 text-gray-700" }
              : snapshot.testMode
                ? { label: "Test mode", tone: "bg-amber-100 text-amber-900" }
                : autoReply === false
                  ? { label: "Auto-reply off", tone: "bg-gray-900/8 text-gray-700" }
                  : { label: "On", tone: "bg-green-100 text-green-900" };
            return (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate text-gray-900">{p.name}</span>
                <span className="flex items-center gap-2">
                  {waiting > 0 && (
                    <span className="text-xs font-semibold text-red-800">
                      {waiting} waiting on you
                    </span>
                  )}
                  <span className={`text-[11px] font-semibold px-1.5 py-0.5 rounded ${status.tone}`}>{status.label}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ---------- Events ----------

function EventsNearby({ location, label, onOpenTool }: { location: string; label: string | null; onOpenTool: (t: ToolId) => void }) {
  const [events, setEvents] = useState<LocalEvent[] | null | "none" | "error">(null);
  useEffect(() => {
    if (!location) {
      setEvents("none");
      return;
    }
    const ctrl = new AbortController();
    setEvents(null);
    searchEvents({ location, radiusKm: 25, days: 30, signal: ctrl.signal })
      .then((r) => {
        if (!r) return setEvents("none");
        const today = todayISO();
        const upcoming = r.events
          .filter((e) => e.end >= today)
          .sort((a, b) => (a.days.find((d) => d >= today) ?? a.start).localeCompare(b.days.find((d) => d >= today) ?? b.start))
          .slice(0, 3);
        setEvents(upcoming);
      })
      .catch((err) => !ctrl.signal.aborted && setEvents(err?.name === "AbortError" ? null : "error"));
    return () => ctrl.abort();
  }, [location]);

  return (
    <Card title={label ? `Coming up near ${label}` : "Coming up nearby"} icon={PartyPopper} action={<OpenLink label="Event Finder" onClick={() => onOpenTool("events")} />}>
      {events === null ? (
        <Loading />
      ) : events === "none" ? (
        <Muted>Add your property&apos;s address to see events near it.</Muted>
      ) : events === "error" ? (
        <Muted>Couldn&apos;t load events just now.</Muted>
      ) : events.length === 0 ? (
        <Muted>No events within 25 km in the next 30 days.</Muted>
      ) : (
        <ul className="divide-y divide-pink-100">
          {events.map((e) => {
            const next = e.days.find((d) => d >= todayISO()) ?? e.start;
            return (
              <li key={e.id} className="py-2 text-sm">
                <a href={e.url} target="_blank" rel="noopener noreferrer" className="font-medium text-gray-900 hover:underline break-words">
                  {e.name}
                </a>
                <p className="text-xs text-gray-500 mt-0.5">
                  {formatDate(next).replace(/ \d{4}$/, "")}
                  {e.venue && ` · ${e.venue}`}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ---------- Usage and plan ----------

const USAGE_ICONS: Record<UsageMetric, LucideIcon> = { walkthrough: Route, ai_enhance: ImageIcon, listing: Sparkles, emails: CalendarCheck };

function UsageAndPlan({ usage, plan, onOpenTool }: { usage: Record<UsageMetric, MetricUsage> | null; plan: Plan | undefined; onOpenTool: (t: ToolId) => void }) {
  return (
    <Card title="This month" icon={Gauge} action={<OpenLink label="Billing" onClick={() => onOpenTool("billing")} />}>
      {!usage ? (
        <Loading />
      ) : (
        <ul className="space-y-3">
          {USAGE_METRIC_IDS.map((id) => {
            const u = usage[id];
            const Icon = USAGE_ICONS[id];
            const pct = u.limit ? Math.min(100, Math.round((u.used / u.limit) * 100)) : 0;
            return (
              <li key={id}>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2 text-gray-900">
                    <Icon size={15} className="shrink-0 text-gray-500" /> {USAGE_METRICS[id].label}
                  </span>
                  <span className={`text-xs ${u.remaining <= 0 ? "text-red-700 font-semibold" : "text-gray-500"}`}>
                    {formatCount(u.used)} of {formatCount(u.limit)}
                  </span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-gray-900/10 overflow-hidden">
                  <div className={`h-full rounded-full ${u.remaining <= 0 ? "bg-red-600" : "bg-gray-900"}`} style={{ width: `${pct}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-5 pt-4 border-t border-pink-100 text-sm">
        {plan === undefined ? (
          <Loading />
        ) : plan === null ? (
          <Muted>Your plan details are under Billing.</Muted>
        ) : (
          <div className="flex items-start gap-2">
            <CreditCard size={16} className="shrink-0 mt-0.5 text-gray-500" />
            <p className="text-gray-700">
              Your plan covers <span className="font-semibold text-gray-900">{plan.properties} {plan.properties === 1 ? "property" : "properties"}</span>.
              {plan.nextBillingDate ? (
                <>
                  {" "}
                  Next bill {formatPrice(plan.monthlyTotal)} {gstLabel()} on {formatDueDate(plan.nextBillingDate)}.
                </>
              ) : (
                " No more payments are scheduled."
              )}
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

// ---------- Recent activity ----------

function RecentActivity({ propertyId, names, onSeeActivity }: { propertyId: string | null; names: Record<string, string>; onSeeActivity: () => void }) {
  const { latest, open } = useActivity();
  const items = (latest ?? []).filter((a) => !propertyId || a.propertyId === propertyId).slice(0, 5);
  return (
    <Card title="Recent activity" icon={CheckCircle2} action={<OpenLink label="See all" onClick={onSeeActivity} />}>
      {latest === null ? (
        <Loading />
      ) : items.length === 0 ? (
        <Muted>Nothing yet. New bookings, cleans and tool results will show here.</Muted>
      ) : (
        <ul className="-mx-3">
          {items.map((a) => (
            <li key={a.id}>
              <ActivityItemRow item={a} onOpen={open} propertyName={!propertyId && a.propertyId ? names[a.propertyId] : undefined} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------- Quick links ----------

const TOOLS: [ToolId, string, LucideIcon][] = [
  ["cleaning", "Cleaning Scheduler", CalendarCheck],
  ["listing", "Listing Optimiser", Sparkles],
  ["images", "Image Refinery", ImageIcon],
  ["walkthrough", "Walkthrough Builder", Route],
  ["events", "Event Finder", PartyPopper],
  ["guests", "AI Guest Replies", MessageSquareText],
];

function QuickLinks({ onOpenTool }: { onOpenTool: (t: ToolId) => void }) {
  return (
    <nav aria-label="Tools" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
      {TOOLS.map(([tool, label, Icon]) => (
        <button
          key={tool}
          type="button"
          onClick={() => onOpenTool(tool)}
          className="glass-card rounded-2xl min-h-12 px-3 py-3 flex flex-col items-center justify-center gap-1.5 text-xs font-display font-semibold text-gray-900 text-center hover:bg-gold-600"
        >
          <Icon size={18} />
          {label}
        </button>
      ))}
    </nav>
  );
}
