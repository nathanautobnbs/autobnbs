"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  CircleDashed,
  History,
  LogIn,
  LogOut,
  MessageSquareText,
  PartyPopper,
  type LucideIcon,
} from "lucide-react";
import { cleaningRepository } from "@/lib/cleaning/repository";
import { cleaningAlerts } from "@/lib/cleaning/jobs";
import { suggestedShort } from "@/lib/cleaning/suggestion";
import { onCleaningChanged } from "../cleaning/cleanEvents";
import { noticeStillApplies } from "@/lib/cleaning/syncHealth";
import { addDays, formatDate, formatTime, todayISO } from "@/lib/cleaning/dates";
import type { CleaningData, CleaningJob } from "@/lib/cleaning/types";
import { usageRepository, type MetricUsage, type UsageMetric } from "@/lib/billing/usage";
import { formatCount, usageResetDate } from "@/lib/billing/usageLimits";
import { formatDueDate } from "@/lib/billing/paymentDates";
import { formatPrice, gstLabel } from "@/lib/billing/plans";
import { EVENTS_LIVE } from "@/lib/events/config";
import { searchEvents } from "@/lib/events/source";
import type { LocalEvent } from "@/lib/events/types";
import { useGuestReplies, useGuestRepliesLive } from "../guests/GuestRepliesContext";
import { usePropertySelection } from "../PropertyContext";
import { useActivity } from "../activity/ActivityContext";
import ActivityItemRow from "../activity/ActivityItemRow";

// The dashboard's home, for the property chosen in the switcher (or all):
// what needs the host, a few numbers, the week ahead, recent activity,
// guest replies and nearby events.

export type ToolId = "properties" | "cleaning" | "listing" | "images" | "walkthrough" | "events" | "guests" | "billing";

type Plan = { properties: number; slots: number; monthlyTotal: number; nextBillingDate: string | null; status: string } | null;

const DAYS = 7;
const CARD = "rounded-2xl border border-gray-200 bg-white";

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

  const guestRepliesLive = useGuestRepliesLive();
  // Reloads the cleans when the bell or Activity page acts on one.
  useEffect(() => onCleaningChanged(() => cleaningRepository.load().then(setData, () => {})), []);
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

  const names = useMemo(() => Object.fromEntries(properties.map((p) => [p.id, p.name])), [properties]);
  const inScope = useMemo(() => (id: string | null | undefined) => !selectedId || id === selectedId, [selectedId]);
  const week = useMemo(() => (data ? weekEntries(data, inScope) : null), [data, inScope]);

  if (properties.length === 0) return <GettingStarted data={data} onOpenTool={onOpenTool} />;

  const eventsAt = selected ?? properties.find((p) => p.address);

  return (
    <div className="space-y-6">
      <NeedsAttention data={data} paymentDueBy={paymentDueBy} inScope={inScope} onOpenTool={onOpenTool} />
      <GettingStarted data={data} onOpenTool={onOpenTool} />

      <StatTiles week={week} usage={usage} plan={plan} onOpenTool={onOpenTool} />

      {/* Wide: the week (2/3) beside recent activity (1/3), then guest
          replies and events half and half. Mid-size: the week full width,
          the rest 2-up. Phones: one column. */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-6 items-start">
        <div className="md:col-span-2 xl:col-span-4">
          <ThisWeek week={week} failed={loadFailed} showProperty={!selectedId} names={names} onOpenTool={onOpenTool} />
        </div>
        <div className="xl:col-span-2">
          <RecentActivity propertyId={selectedId} names={names} onSeeActivity={onSeeActivity} />
        </div>
        {guestRepliesLive && (
          <div className="xl:col-span-3">
            <GuestStatus onOpenTool={onOpenTool} />
          </div>
        )}
        {EVENTS_LIVE && (
          <div className="xl:col-span-3">
            <EventsNearby location={eventsAt?.address ?? ""} label={selected ? null : (eventsAt?.name ?? null)} onOpenTool={onOpenTool} />
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- Building blocks ----------

function Card({ title, icon: Icon, action, children }: { title: string; icon: LucideIcon; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className={`${CARD} p-5 sm:p-6 min-w-0`}>
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className="font-display font-bold text-base text-gray-900 flex items-center gap-2">
          <Icon size={17} className="shrink-0 text-gray-500" /> {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function OpenLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="shrink-0 -my-2 min-h-11 px-2 text-xs font-display font-semibold text-gray-500 hover:text-gray-900 hover:underline">
      {label} →
    </button>
  );
}

const Muted = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-gray-500">{children}</p>;
const Loading = () => <Muted>Loading…</Muted>;

// "10:00 am" → "10am", "3:30 pm" → "3:30pm".
const shortTime = (t: string) => formatTime(t).replace(":00", "").replace(" ", "");

// ---------- The week's entries ----------

type Status = { label: string; tone: "ok" | "wait" | "bad" | "suggested" };
type Entry = { key: string; date: string; order: number; kind: "out" | "clean" | "in"; time: string; status?: Status; propertyId: string };

function cleanerStatus(job: CleaningJob, cleaners: Record<string, string>): Status {
  const who = job.sentCleanerId ? cleaners[job.sentCleanerId] : job.cleanerId ? cleaners[job.cleanerId] : undefined;
  const first = who?.split(" ")[0] ?? "Cleaner";
  if (job.confirmStatus === "confirmed") return { label: `${first} confirmed`, tone: "ok" };
  if (job.confirmStatus === "declined" && job.suggested) {
    return { label: `New time suggested: ${suggestedShort(job.suggested.date, job.suggested.time)}`, tone: "suggested" };
  }
  if (job.confirmStatus === "declined") return { label: `${first} declined`, tone: "bad" };
  if (job.confirmStatus === "no_response") return { label: `No reply from ${first}`, tone: "bad" };
  if (job.sentAt) return { label: `Sent to ${first}`, tone: "wait" };
  if (job.cleanerId) return { label: `${first}, not sent`, tone: "wait" };
  return { label: "No cleaner", tone: "bad" };
}

function weekEntries(data: CleaningData, inScope: (id: string) => boolean): { days: string[]; entries: Entry[] } {
  const today = todayISO();
  const days = Array.from({ length: DAYS }, (_, i) => addDays(today, i));
  const within = (d: string) => d >= days[0] && d <= days[DAYS - 1];
  const cleaners = Object.fromEntries(data.cleaners.map((c) => [c.id, c.name]));
  const props = Object.fromEntries(data.properties.map((p) => [p.id, p]));
  const entries: Entry[] = [];
  for (const [pid, list] of Object.entries(data.bookings)) {
    if (!inScope(pid) || !props[pid]) continue;
    for (const b of list) {
      if (b.kind !== "reserved") continue;
      if (within(b.end)) entries.push({ key: `out:${pid}:${b.uid}`, date: b.end, order: 0, kind: "out", time: props[pid].checkoutTime, propertyId: pid });
      if (within(b.start)) entries.push({ key: `in:${pid}:${b.uid}`, date: b.start, order: 2, kind: "in", time: props[pid].checkinTime, propertyId: pid });
    }
  }
  for (const j of data.jobs) {
    if (j.status !== "scheduled" || !within(j.date) || !inScope(j.propertyId)) continue;
    entries.push({ key: `clean:${j.id}`, date: j.date, order: 1, kind: "clean", time: j.time, status: cleanerStatus(j, cleaners), propertyId: j.propertyId });
  }
  entries.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order || a.time.localeCompare(b.time));
  return { days, entries };
}

// ---------- Getting started ----------

function GettingStarted({ data, onOpenTool }: { data: CleaningData | null; onOpenTool: (t: ToolId) => void }) {
  const { properties } = usePropertySelection();
  const steps: { done: boolean; label: string; blurb: string; tool: ToolId }[] = [
    { done: properties.length > 0, label: "Add your property", blurb: "Its name and address. Every tool works from it.", tool: "properties" },
    { done: properties.some((p) => p.icalUrl), label: "Add your Airbnb calendar link (iCal)", blurb: "So every check-out becomes a clean automatically.", tool: "properties" },
    { done: (data?.cleaners.length ?? 0) > 0, label: "Add your cleaner", blurb: "Then send each clean to them in one click.", tool: "cleaning" },
  ];
  if (data === null && properties.length > 0) return null;
  if (steps.every((s) => s.done)) return null;
  const next = steps.find((s) => !s.done)!;
  return (
    <section className={`${CARD} p-5 sm:p-6`}>
      <h3 className="font-display font-bold text-lg text-gray-900">Get started</h3>
      <p className="text-sm text-gray-500 mt-1">Three steps and the dashboard fills itself in.</p>
      <ol className="mt-4 grid gap-3 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.label} className="flex items-start gap-3">
            {s.done ? <CheckCircle2 size={20} className="shrink-0 text-green-700" /> : <CircleDashed size={20} className="shrink-0 text-gray-400" />}
            <div className="min-w-0">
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
  const [expanded, setExpanded] = useState(false);
  const { openLink } = useActivity();
  const go = (i: { tool: ToolId; link?: string }) => (i.link ? openLink(i.link) : onOpenTool(i.tool));
  // Most urgent first: a failed payment, then cleaning problems, then notices.
  const items = useMemo(() => {
    // link: one clean's panel, for an alert about it.
    const list: { key: string; message: string; tool: ToolId; action: string; danger: boolean; link?: string }[] = [];
    if (paymentDueBy !== undefined) {
      list.push({
        key: "payment",
        message: paymentDueBy
          ? `Your payment didn't go through. Update your card by ${formatDueDate(paymentDueBy)} to keep Host Tools.`
          : "Your payment didn't go through. Update your card to keep Host Tools.",
        tool: "billing",
        action: "Update card",
        danger: true,
      });
    }
    if (data) {
      // A failing calendar first: new bookings get no cleans until it's fixed.
      for (const n of data.notices) {
        if (n.kind === "sync_failing" && noticeStillApplies(n, data.properties) && inScope(n.propertyId)) {
          list.push({ key: `notice:${n.id}`, message: n.message, tool: "cleaning", action: "Open", danger: true });
        }
      }
      const alerts = cleaningAlerts({ jobs: data.jobs, properties: data.properties, cleaners: data.cleaners, bookings: data.bookings, suggestions: data.suggestions });
      for (const a of [...alerts.filter((x) => x.severity === "danger"), ...alerts.filter((x) => x.severity !== "danger")]) {
        if (!inScope(a.propertyId)) continue;
        list.push({
          key: a.key,
          message: a.message,
          tool: "cleaning",
          action: a.action === "suggestion" ? "Review new time" : "Sort it out",
          danger: a.severity === "danger",
          link: a.jobKey ? `/dashboard?section=cleaning&property=${encodeURIComponent(a.propertyId)}&clean=${encodeURIComponent(a.jobKey)}` : undefined,
        });
      }
      for (const n of data.notices) {
        if (n.kind === "sync_failing" || !noticeStillApplies(n, data.properties)) continue;
        if (inScope(n.propertyId)) list.push({ key: `notice:${n.id}`, message: n.message, tool: "cleaning", action: "Open", danger: false });
      }
    }
    return list;
  }, [data, paymentDueBy, inScope]);

  if (items.length === 0) return null;
  const [top, ...rest] = items;
  const tone = top.danger ? "border-red-200 bg-red-50 text-red-900" : "border-amber-200 bg-amber-50 text-amber-900";
  return (
    <section className={`rounded-2xl border ${tone}`} aria-label="Needs attention">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 sm:px-5 py-3">
        <AlertTriangle size={18} className="shrink-0" />
        <p className="flex-1 min-w-[12rem] text-sm font-medium">{top.message}</p>
        {rest.length > 0 && (
          <button type="button" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded} className="inline-flex items-center gap-1 text-sm font-medium underline-offset-2 hover:underline min-h-11">
            and {rest.length} more <ChevronDown size={15} className={`transition-transform ${expanded ? "rotate-180" : ""}`} />
          </button>
        )}
        <button type="button" onClick={() => go(top)} className="inline-flex items-center gap-1.5 bg-gray-900 text-white font-display font-semibold text-sm px-4 min-h-10 rounded-full hover:bg-gray-800">
          {top.action} <ArrowRight size={15} />
        </button>
      </div>
      {expanded && (
        <ul className="border-t border-current/10 px-4 sm:px-5 py-2">
          {rest.map((i) => (
            <li key={i.key}>
              <button type="button" onClick={() => go(i)} className="w-full text-left flex items-start gap-2 py-2 text-sm hover:underline">
                <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${i.danger ? "bg-red-600" : "bg-amber-500"}`} aria-hidden />
                <span className="flex-1 min-w-0 break-words text-gray-900">{i.message}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------- Stat tiles ----------

function Tile({ label, value, sub, dot, onClick }: { label: string; value: string; sub?: string; dot?: "ok" | "wait" | "bad"; onClick: () => void }) {
  const dotTone = dot === "ok" ? "bg-green-600" : dot === "wait" ? "bg-amber-500" : dot === "bad" ? "bg-red-600" : "";
  return (
    <button type="button" onClick={onClick} className={`${CARD} text-left p-4 sm:p-5 hover:border-gray-300 transition-colors min-w-0`}>
      <p className="text-xs font-display font-semibold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-2 flex items-center gap-2 font-display font-bold text-xl sm:text-2xl text-gray-900">
        {dot && <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotTone}`} aria-hidden />}
        <span className="truncate">{value}</span>
      </p>
      {sub && <p className="mt-1 text-xs text-gray-500 truncate">{sub}</p>}
    </button>
  );
}

function StatTiles({
  week,
  usage,
  plan,
  onOpenTool,
}: {
  week: { days: string[]; entries: Entry[] } | null;
  usage: Record<UsageMetric, MetricUsage> | null;
  plan: Plan | undefined;
  onOpenTool: (t: ToolId) => void;
}) {
  const { snapshot } = useGuestReplies();
  const { properties, selectedId } = usePropertySelection();
  const shown = properties.filter((p) => !selectedId || p.id === selectedId);

  const connected = snapshot ? shown.filter((p) => snapshot.connections[p.id] === "connected").length : 0;
  const waiting = snapshot
    ? snapshot.conversations.filter((c) => shown.some((p) => p.id === c.propertyId) && (c.flag || c.draft)).length +
      snapshot.unanswered.filter((q) => shown.some((p) => p.id === q.propertyId)).length
    : 0;
  const guest = !snapshot
    ? { value: "…", dot: undefined }
    : snapshot.available === false
      ? { value: "Coming soon", dot: undefined }
    : connected === 0
      ? { value: "Not connected", dot: "wait" as const }
      : snapshot.testMode
        ? { value: "Test mode", dot: "wait" as const }
        : { value: "On", dot: "ok" as const };

  const cleans = week?.entries.filter((e) => e.kind === "clean") ?? [];
  const problems = cleans.filter((c) => c.status?.tone !== "ok").length;
  const videos = usage?.walkthrough;
  const reset = formatDate(usageResetDate()).split(" ").slice(1, 3).join(" ");

  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
      <Tile
        label="Guest replies"
        value={guest.value}
        dot={guest.dot}
        sub={!snapshot || snapshot.available === false ? undefined : waiting ? `${waiting} waiting on you` : connected ? "Nothing waiting on you" : "Connect to answer guests"}
        onClick={() => onOpenTool("guests")}
      />
      <Tile
        label="Cleans this week"
        value={week ? String(cleans.length) : "…"}
        dot={week && cleans.length ? (problems ? "wait" : "ok") : undefined}
        sub={week ? (cleans.length === 0 ? "None in the next 7 days" : problems ? `${problems} not confirmed yet` : "All confirmed") : undefined}
        onClick={() => onOpenTool("cleaning")}
      />
      <Tile
        label="Walkthrough videos left"
        value={videos ? `${formatCount(videos.remaining)} of ${formatCount(videos.limit)}` : "…"}
        sub={`Resets ${reset}`}
        onClick={() => onOpenTool("walkthrough")}
      />
      <Tile
        label="Next bill"
        value={plan === undefined ? "…" : plan?.nextBillingDate ? formatDate(plan.nextBillingDate).split(" ").slice(1, 3).join(" ") : "—"}
        sub={
          plan === undefined
            ? undefined
            : plan?.nextBillingDate
              ? `${formatPrice(plan.monthlyTotal)} ${gstLabel()} · ${plan.properties} ${plan.properties === 1 ? "property" : "properties"}`
              : "See Billing"
        }
        onClick={() => onOpenTool("billing")}
      />
    </div>
  );
}

// ---------- This week ----------

const CHIP_TONE: Record<Status["tone"], string> = {
  ok: "bg-green-50 text-green-900 border-green-200",
  wait: "bg-amber-50 text-amber-900 border-amber-200",
  bad: "bg-red-50 text-red-900 border-red-200",
  suggested: "bg-purple-50 text-purple-900 border-purple-300",
};
const KIND: Record<Entry["kind"], { label: string; icon: LucideIcon }> = {
  out: { label: "Check-out", icon: LogOut },
  clean: { label: "Clean", icon: CalendarCheck },
  in: { label: "Check-in", icon: LogIn },
};

function ThisWeek({
  week,
  failed,
  showProperty,
  names,
  onOpenTool,
}: {
  week: { days: string[]; entries: Entry[] } | null;
  failed: boolean;
  showProperty: boolean;
  names: Record<string, string>;
  onOpenTool: (t: ToolId) => void;
}) {
  const today = todayISO();
  return (
    <Card title="This week" icon={CalendarCheck} action={<OpenLink label="Cleaning Scheduler" onClick={() => onOpenTool("cleaning")} />}>
      {!week ? (
        failed ? <Muted>Couldn&apos;t load your cleans. Reload the page to try again.</Muted> : <Loading />
      ) : week.entries.length === 0 ? (
        <Muted>No check-ins, check-outs or cleans in the next 7 days.</Muted>
      ) : (
        <>
          {/* Tablets and up: a strip of 7 day columns. */}
          <div className="hidden md:grid grid-cols-7 gap-2">
            {week.days.map((day) => {
              const entries = week.entries.filter((e) => e.date === day);
              const [weekday, date] = formatDate(day).split(" ");
              return (
                <div key={day} className={`rounded-xl p-2 min-h-[8rem] min-w-0 ${day === today ? "bg-gray-100" : "bg-gray-50"}`}>
                  <p className="text-[11px] font-display font-semibold uppercase tracking-wide text-gray-500">{day === today ? "Today" : weekday}</p>
                  <p className="font-display font-bold text-lg text-gray-900 leading-tight">{date}</p>
                  <ul className="mt-2 space-y-1">
                    {entries.map((e) => {
                      const k = KIND[e.kind];
                      const tone = e.status ? CHIP_TONE[e.status.tone] : "bg-white text-gray-700 border-gray-200";
                      return (
                        <li
                          key={e.key}
                          title={`${k.label} ${formatTime(e.time)}${e.status ? `: ${e.status.label}` : ""}${showProperty ? ` · ${names[e.propertyId] ?? ""}` : ""}`}
                          className={`rounded-lg border px-1.5 py-1 text-[11px] leading-tight ${tone}`}
                        >
                          <span className="block truncate font-semibold">
                            {e.kind === "clean" ? "Clean" : e.kind === "out" ? "Out" : "In"} {shortTime(e.time)}
                          </span>
                          {e.status && <span className="block truncate">{e.status.label}</span>}
                          {showProperty && <span className="block truncate opacity-70">{names[e.propertyId]}</span>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>

          {/* Phones: a simple list by day. */}
          <ol className="md:hidden space-y-4">
            {week.days
              .filter((d) => week.entries.some((e) => e.date === d))
              .map((day) => (
                <li key={day}>
                  <p className="text-xs font-display font-semibold uppercase tracking-wide text-gray-500">
                    {day === today ? "Today" : formatDate(day).replace(/ \d{4}$/, "")}
                  </p>
                  <ul className="mt-1.5 space-y-1.5">
                    {week.entries
                      .filter((e) => e.date === day)
                      .map((e) => {
                        const k = KIND[e.kind];
                        return (
                          <li key={e.key} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                            <k.icon size={15} className="shrink-0 text-gray-500" />
                            <span className="text-gray-900">
                              {k.label} {formatTime(e.time)}
                            </span>
                            {showProperty && <span className="text-gray-500 truncate">· {names[e.propertyId]}</span>}
                            {e.status && <span className={`text-[11px] font-semibold px-1.5 py-0.5 rounded border ${CHIP_TONE[e.status.tone]}`}>{e.status.label}</span>}
                          </li>
                        );
                      })}
                  </ul>
                </li>
              ))}
          </ol>
        </>
      )}
    </Card>
  );
}

// ---------- Recent activity ----------

function RecentActivity({ propertyId, names, onSeeActivity }: { propertyId: string | null; names: Record<string, string>; onSeeActivity: () => void }) {
  const { latest, open } = useActivity();
  const items = (latest ?? []).filter((a) => !propertyId || a.propertyId === propertyId).slice(0, 5);
  return (
    <Card title="Recent activity" icon={History} action={<OpenLink label="See all" onClick={onSeeActivity} />}>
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

// ---------- Guest replies by property ----------

function GuestStatus({ onOpenTool }: { onOpenTool: (t: ToolId) => void }) {
  const { snapshot, settings } = useGuestReplies();
  const { properties, selectedId } = usePropertySelection();
  const shown = properties.filter((p) => !selectedId || p.id === selectedId);
  return (
    <Card title="Guest replies by property" icon={MessageSquareText} action={<OpenLink label="Guest inbox" onClick={() => onOpenTool("guests")} />}>
      {!snapshot ? (
        <Loading />
      ) : (
        <ul className="divide-y divide-gray-100">
          {shown.map((p) => {
            const connected = snapshot.connections[p.id] === "connected";
            const waiting =
              snapshot.conversations.filter((c) => c.propertyId === p.id && (c.flag || c.draft)).length +
              snapshot.unanswered.filter((q) => q.propertyId === p.id).length;
            const autoReply = settings[p.id]?.autoReply;
            const status = !connected
              ? { label: "Not connected", tone: "bg-gray-100 text-gray-700" }
              : snapshot.testMode
                ? { label: "Test mode", tone: "bg-amber-50 text-amber-900" }
                : autoReply === false
                  ? { label: "Auto-reply off", tone: "bg-gray-100 text-gray-700" }
                  : { label: "On", tone: "bg-green-50 text-green-900" };
            return (
              <li key={p.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate text-gray-900">{p.name}</span>
                <span className="flex items-center gap-2">
                  {waiting > 0 && <span className="text-xs font-semibold text-red-800">{waiting} waiting on you</span>}
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${status.tone}`}>{status.label}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ---------- Events nearby ----------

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
        const next = (e: LocalEvent) => e.days.find((d) => d >= today) ?? e.start;
        setEvents(r.events.filter((e) => e.end >= today).sort((a, b) => next(a).localeCompare(next(b))).slice(0, 3));
      })
      .catch((err) => !ctrl.signal.aborted && setEvents(err?.name === "AbortError" ? null : "error"));
    return () => ctrl.abort();
  }, [location]);

  return (
    <Card title={label ? `Events near ${label}` : "Events nearby"} icon={PartyPopper} action={<OpenLink label="Event Finder" onClick={() => onOpenTool("events")} />}>
      {events === null ? (
        <Loading />
      ) : events === "none" ? (
        <Muted>Add your property&apos;s address to see events near it.</Muted>
      ) : events === "error" ? (
        <Muted>Couldn&apos;t load events just now.</Muted>
      ) : events.length === 0 ? (
        <Muted>No events within 25 km in the next 30 days.</Muted>
      ) : (
        <ul className="divide-y divide-gray-100">
          {events.map((e) => {
            const next = e.days.find((d) => d >= todayISO()) ?? e.start;
            return (
              <li key={e.id} className="py-2.5 text-sm">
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

