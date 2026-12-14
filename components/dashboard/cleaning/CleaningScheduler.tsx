"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CalendarClock, ChevronLeft, ChevronRight, Loader2, MessageCircle, Plus, RefreshCw, Users } from "lucide-react";
import { cleaningRepository as repo } from "@/lib/cleaning/repository";
import { cleaningJobAction, dismissCleaningNotice } from "@/lib/cleaning/supabaseRepository";
import { cleanerConflicts, cleaningAlerts, moveWarnings, overlappingStays, previewMove, type CleaningAlert } from "@/lib/cleaning/jobs";
import { shortWhen } from "@/lib/cleaning/suggestion";
import { saveProperty as savePropertyRow, syncPropertyCalendar } from "@/lib/cleaning/properties";
import { addDays, formatDate, todayISO, weekdayMondayFirst } from "@/lib/cleaning/dates";
import type { Booking, Cleaner, CleaningData, CleaningJob, ManualJob, SchedulerProperty } from "@/lib/cleaning/types";
import CalendarView from "./CalendarView";
import { DayDetails } from "./MonthCalendar";
import StayDetails from "./StayDetails";
import JobDetails, { type JobPatch, type SendState } from "./JobDetails";
import { CleaningSettings, type SyncState } from "./PropertySettings";
import { Legend, PropertyWeek } from "./WeekBoard";
import AttentionBar, { type AttentionItem } from "./AttentionBar";
import SidePanel from "./SidePanel";
import ManualJobForm from "./ManualJobForm";
import CleanersManager from "./CleanersManager";
import HostDetailsCard, { isHostComplete } from "./HostDetailsCard";
import ConfirmSendDialog, { ConfirmDialog } from "./ConfirmSendDialog";
import ChatPanel from "./ChatPanel";
import { useCleanerResponses } from "./useCleanerResponses";
import { onCleaningChanged, onOpenClean, takeOpenClean } from "./cleanEvents";
import { useActivity } from "../activity/ActivityContext";
import { useUnreadMessages } from "./UnreadMessages";
import { sectionHeading } from "./ui";
import { usePropertySelection } from "../PropertyContext";
import { dashboardPath } from "@/lib/dashboardPath";
import { noticeStillApplies } from "@/lib/cleaning/syncHealth";
import UsageBadge, { useUsage } from "../usage/UsageBadge";

// What the side panel shows, if it's open.
type Panel =
  | { kind: "job"; jobId: string; edit?: boolean }
  | { kind: "add"; propertyId: string; date: string }
  | { kind: "settings"; propertyId: string }
  | { kind: "cleaners" }
  | { kind: "stay"; propertyId: string; stay: Booking }
  | { kind: "day"; date: string };

// The scheduler's two tabs: the week of cleans, or the calendar of stays.
export type SchedulerView = "schedule" | "calendar";

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (iso: string) => `${Number(iso.slice(8))} ${MONTH[Number(iso.slice(5, 7)) - 1]}`;

// Whether the scheduler has been opened since the dashboard loaded.
let openedBefore = false;

export default function CleaningScheduler({
  keepProperty,
  view = "schedule",
  onView,
}: {
  keepProperty?: React.MutableRefObject<boolean>;
  view?: SchedulerView;
  onView?: (view: SchedulerView) => void;
}) {
  const [data, setData] = useState<CleaningData | null>(null);
  const [sync, setSync] = useState<Record<string, SyncState>>({});
  const [send, setSend] = useState<Record<string, SendState>>({});
  const [error, setError] = useState<string | null>(null);
  // The open "Send this cleaning job to …?" dialog, resolved with the answer.
  const [pendingSend, setPendingSend] = useState<{ cleaner: Cleaner; resolve: (send: boolean) => void } | null>(null);
  // The job whose chat panel is open.
  const [chatJobId, setChatJobId] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  // Accepting a cleaner's suggested time that needs a warning first.
  const [pendingAccept, setPendingAccept] = useState<{ job: CleaningJob; when: string; blocked: string | null; warnings: string[] } | null>(null);
  // Weeks from this one (0 = this week, Monday to Sunday).
  const [weekOffset, setWeekOffset] = useState(0);
  const { unread } = useUnreadMessages();
  // The property switcher: one property's cleans, or all of them.
  const { selectedId, select, refresh: refreshSwitcher } = usePropertySelection();
  // The first time it's opened it shows every property's week, unless it
  // was opened for one property (from its page, or a link for it).
  useEffect(() => {
    if (openedBefore) return;
    openedBefore = true;
    if (!keepProperty?.current) select(null);
    // Once, when the scheduler first opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Job and chat emails to cleaners are limited per month (counted by the server).
  const emailUsage = useUsage("emails");

  const today = todayISO();
  const week = useMemo(() => {
    const monday = addDays(today, -weekdayMondayFirst(today) + weekOffset * 7);
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }, [today, weekOffset]);

  // A failed load keeps whatever was showing and reports why.
  const refresh = useCallback(async () => {
    try {
      setData(await repo.load());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load your schedule.");
    }
  }, []);

  // Wraps every write so a failure shows up instead of vanishing.
  const mutate = useCallback(
    async (write: () => Promise<unknown>) => {
      try {
        await write();
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't save your changes.");
        throw err;
      } finally {
        // The switcher lists the same properties.
        await Promise.all([refresh(), refreshSwitcher().catch(() => {})]);
      }
    },
    [refresh, refreshSwitcher]
  );

  const syncProperty = useCallback(
    async (property: SchedulerProperty) => {
      if (!property.icalUrl) return;
      setSync((s) => ({ ...s, [property.id]: { status: "syncing" } }));
      try {
        await syncPropertyCalendar(property);
        setSync((s) => ({ ...s, [property.id]: { status: "idle" } }));
      } catch (err) {
        setSync((s) => ({
          ...s,
          [property.id]: { status: "error", error: err instanceof Error ? err.message : "Sync failed." },
        }));
      }
      await refresh();
    },
    [refresh]
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Sync every linked property once when the scheduler opens (the hourly
  // sync runs anyway; this catches anything since).
  const autoSynced = useRef(false);
  useEffect(() => {
    if (!data || autoSynced.current) return;
    autoSynced.current = true;
    data.properties.forEach((p) => p.icalUrl && syncProperty(p));
  }, [data, syncProperty]);

  const saveProperty = (property: SchedulerProperty) =>
    mutate(() => savePropertyRow(property, data?.properties.find((p) => p.id === property.id)));

  const toggleDone = (job: CleaningJob) => {
    mutate(() => repo.saveJobStatus({ jobId: job.id, done: !job.done, sentAt: job.sentAt })).catch(() => {});
  };

  const askToSend = (cleaner: Cleaner) => new Promise<boolean>((resolve) => setPendingSend({ cleaner, resolve }));

  const answerSend = (yes: boolean) => {
    pendingSend?.resolve(yes);
    setPendingSend(null);
  };

  // Emails the job (to its cleaner, or `cleanerId`): the server builds the
  // email from the saved job and records it as sent.
  const sendToCleaner = async (job: CleaningJob, cleanerId?: string) => {
    setSend((s) => ({ ...s, [job.id]: { status: "sending" } }));
    try {
      await mutate(() => cleaningJobAction({ action: "send", jobId: job.id, cleanerId }));
      setSend((s) => {
        const next = { ...s };
        delete next[job.id];
        return next;
      });
    } catch (err) {
      setError(null);
      setSend((s) => ({
        ...s,
        [job.id]: { status: "error", error: err instanceof Error ? err.message : "Sending failed." },
      }));
    } finally {
      emailUsage.refresh();
    }
  };

  // "Send to cleaner" on an existing job: confirm, then send.
  const requestSend = async (job: CleaningJob, cleanerId?: string) => {
    const cleaner = data?.cleaners.find((c) => c.id === (cleanerId ?? job.cleanerId));
    if (!cleaner || !(await askToSend(cleaner))) return;
    await sendToCleaner(job, cleaner.id);
  };

  // "Send to cleaner" in the new clean form: confirm, then save and send.
  // Resolves false if the host cancelled (the form stays open).
  const saveAndSendManual = async (manual: ManualJob): Promise<boolean> => {
    const cleaner = data?.cleaners.find((c) => c.id === manual.cleanerId);
    if (!cleaner || !(await askToSend(cleaner))) return false;
    await mutate(() =>
      cleaningJobAction({
        action: "create",
        id: manual.id,
        propertyId: manual.propertyId,
        date: manual.date,
        time: manual.time,
        cleanerId: manual.cleanerId,
        note: manual.note,
        send: true,
      })
    );
    emailUsage.refresh();
    return true;
  };

  const updateJob = (job: CleaningJob, patch: JobPatch) =>
    mutate(() => cleaningJobAction({ action: "update", jobId: job.id, ...patch })).finally(() => emailUsage.refresh());

  const cancelJob = (job: CleaningJob) => mutate(() => cleaningJobAction({ action: "cancel", jobId: job.id }));

  // Only the selected property's, unless "All properties" is selected.
  const shownProperties = useMemo(
    () => (data?.properties ?? []).filter((p) => !selectedId || p.id === selectedId),
    [data, selectedId]
  );
  const shownIds = useMemo(() => new Set(shownProperties.map((p) => p.id)), [shownProperties]);
  const jobs = useMemo(() => (data?.jobs ?? []).filter((j) => shownIds.has(j.propertyId)), [data, shownIds]);
  // Same cleaner booked at two properties at once (across every property,
  // so a clash with one not on screen still shows).
  const conflicts = useMemo(() => cleanerConflicts(data?.jobs ?? []), [data]);
  // Cleans whose booking overlaps another stay.
  const doubleBooked = useMemo(() => {
    const ids = new Set<string>();
    for (const p of shownProperties) {
      const uids = new Set(overlappingStays(data?.bookings[p.id] ?? []).flat().map((b) => b.uid));
      for (const j of jobs) if (j.propertyId === p.id && j.bookingUid && uids.has(j.bookingUid)) ids.add(j.id);
    }
    return ids;
  }, [data, shownProperties, jobs]);

  const alerts = useMemo(
    () =>
      data
        ? cleaningAlerts({ jobs, properties: shownProperties, cleaners: data.cleaners, bookings: data.bookings, suggestions: data.suggestions })
        : [],
    [data, jobs, shownProperties]
  );
  const notices = useMemo(
    () =>
      (data?.notices ?? []).filter(
        (n) => (!n.propertyId || shownIds.has(n.propertyId)) && noticeStillApplies(n, data?.properties ?? [])
      ),
    [data, shownIds]
  );

  // Cleaner answers for the cleans on screen (and the one open).
  const panelJobId = panel?.kind === "job" ? panel.jobId : null;
  const sentIds = useMemo(
    () => jobs.filter((j) => j.sentAt && ((j.date >= week[0] && j.date <= week[6]) || j.id === panelJobId)).map((j) => j.id),
    [jobs, week, panelJobId]
  );
  const { responses, notConfigured } = useCleanerResponses(sentIds);

  // From an alert email's "Send to backup cleaner" button
  // (/dashboard?section=cleaning&backup=<job>): offer it straight away.
  const backupHandled = useRef(false);
  useEffect(() => {
    if (!data || backupHandled.current) return;
    backupHandled.current = true;
    const params = new URLSearchParams(window.location.search);
    // From a "suggested another time" email: open that clean.
    const suggested = params.get("suggestion") ?? params.get("clean");
    const key = params.get("backup");
    if (!key && !suggested) return;
    window.history.replaceState(null, "", dashboardPath("/dashboard?section=cleaning"));
    if (suggested) {
      const job = data.jobs.find((j) => j.id === suggested && j.status === "scheduled");
      if (job) openJob(job);
      return;
    }
    const job = data.jobs.find((j) => j.id === key && j.status === "scheduled");
    const property = job && data.properties.find((p) => p.id === job.propertyId);
    if (job && property?.backupCleanerId) requestSend(job, property.backupCleanerId);
    // Runs once, when the schedule first loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Keeps up with the cleaners: their replies and suggested times come in
  // while the page is open. Reloads every minute, when the tab comes back
  // into view, and when the bell or Activity page acts on a clean.
  useEffect(() => {
    const timer = window.setInterval(() => document.visibilityState === "visible" && refresh(), 60_000);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    const stop = onCleaningChanged(refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      stop();
    };
  }, [refresh]);
  // A new notification (a cleaner replied): reload now, not in a minute.
  const { latest: activity } = useActivity();
  const newestActivity = activity?.[0]?.id;
  const seenActivity = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (newestActivity === undefined) return;
    if (seenActivity.current !== undefined && seenActivity.current !== newestActivity) refresh();
    seenActivity.current = newestActivity;
  }, [newestActivity, refresh]);

  // A notification or alert asked for one clean: reload (it may have just
  // changed), then open it.
  useEffect(() => {
    if (!data) return;
    const openRequested = async () => {
      const key = takeOpenClean();
      if (!key) return;
      const fresh = await repo.load().catch(() => null);
      if (fresh) setData(fresh);
      const job = (fresh ?? data).jobs.find((j) => j.id === key);
      if (job) openJob(job);
    };
    openRequested();
    return onOpenClean(openRequested);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!data]);

  // Opens a clean in the side panel, moving the week to it.
  const openJob = (job: CleaningJob, edit = false) => {
    const monday = addDays(today, -weekdayMondayFirst(today));
    setWeekOffset(Math.floor((Date.parse(job.date) - Date.parse(monday)) / (7 * 86_400_000)));
    setPanel({ kind: "job", jobId: job.id, edit });
  };

  const actOnAlert = (alert: CleaningAlert) => {
    const job = alert.jobKey ? jobs.find((j) => j.id === alert.jobKey) : undefined;
    if (!job) return;
    const property = data?.properties.find((p) => p.id === job.propertyId);
    if (alert.action === "backup" && property?.backupCleanerId) return requestSend(job, property.backupCleanerId);
    if (alert.action === "send") return requestSend(job);
    // Assign: open the clean's editor; anything else: open the clean.
    openJob(job, alert.action === "assign");
  };

  // Remember that a job has a chat, so the dashboard keeps checking it for
  // replies even if the job was never sent with "Send to cleaner".
  const recordChat = (job: CleaningJob) => {
    mutate(() => repo.saveJobStatus({ jobId: job.id, done: job.done, sentAt: job.sentAt, chatAt: new Date().toISOString() })).catch(
      () => {}
    );
  };

  // The newest unread message across all jobs, for the banner.
  const latestUnread = useMemo(() => {
    const entries = Object.entries(unread).filter(([id]) => jobs.some((j) => j.id === id));
    if (entries.length === 0) return null;
    const [jobId, summary] = entries.reduce((a, b) => (b[1].latestAt > a[1].latestAt ? b : a));
    const job = jobs.find((j) => j.id === jobId)!;
    return { job, summary, otherJobs: entries.length - 1 };
  }, [unread, jobs]);

  const lookups = useMemo(
    () => ({
      properties: Object.fromEntries(shownProperties.map((p) => [p.id, p])),
      cleaners: Object.fromEntries((data?.cleaners ?? []).map((c) => [c.id, c])) as Record<string, Cleaner>,
    }),
    [data, shownProperties]
  );

  if (!data) {
    return error ? (
      <div className="glass-card rounded-2xl p-10 flex flex-col items-center justify-center text-sm gap-3" role="alert">
        <p className="flex items-center gap-2 text-red-600">
          <AlertCircle size={16} /> {error}
        </p>
        <button
          onClick={() => {
            setError(null);
            refresh();
          }}
          className="text-gray-900 underline"
        >
          Try again
        </button>
      </div>
    ) : (
      <div className="glass-card rounded-2xl p-10 flex items-center justify-center text-gray-500 text-sm gap-2">
        <Loader2 size={16} className="animate-spin" /> Loading your schedule…
      </div>
    );
  }

  const hostReady = isHostComplete(data.host);

  // The cleaner's suggested time: warn first if it won't finish before the
  // next check-in or clashes with another clean, then move and confirm it.
  const acceptSuggestion = async (job: CleaningJob, warned = false) => {
    const suggestion = data.suggestions[job.id];
    const property = data.properties.find((p) => p.id === job.propertyId);
    if (!suggestion || !property) return;
    if (!warned) {
      const bookings = data.bookings[property.id] ?? [];
      const moved = previewMove(job, property, bookings, suggestion.date, suggestion.time);
      const check = moveWarnings({
        job,
        moved,
        cleanerId: job.sentCleanerId ?? job.cleanerId,
        allJobs: data.jobs,
        properties: Object.fromEntries(data.properties.map((p) => [p.id, p])),
        cleaners: lookups.cleaners,
        bookings,
      });
      if (check.blocked || check.warnings.length > 0) {
        setPendingAccept({ job, when: shortWhen(suggestion.date, suggestion.time), ...check });
        return;
      }
    }
    setPendingAccept(null);
    await mutate(() => cleaningJobAction({ action: "accept_suggestion", jobId: job.id, force: true })).catch(() => {});
    emailUsage.refresh();
  };
  const ignoreSuggestion = (job: CleaningJob) => {
    const suggestion = data.suggestions[job.id];
    if (suggestion) mutate(() => dismissCleaningNotice(suggestion.noticeId)).catch(() => {});
  };
  // Agreed with the cleaner by phone or chat.
  const markConfirmed = (job: CleaningJob) => mutate(() => cleaningJobAction({ action: "confirm", jobId: job.id })).catch(() => {});
  const syncingAny = Object.values(sync).some((s) => s.status === "syncing");
  const linked = shownProperties.filter((p) => p.icalUrl);

  // Alerts (most urgent first), then notices from calendar syncs and email
  // bounces, which stay until dismissed.
  const attention: AttentionItem[] = [
    // A failing calendar first: new bookings get no cleans until it's fixed.
    ...notices
      .filter((n) => n.kind === "sync_failing")
      .map(
        (n): AttentionItem => ({
          key: `notice:${n.id}`,
          tone: "danger",
          message: n.message,
          action: n.propertyId
            ? { label: "Fix it", run: () => window.location.assign(dashboardPath(`/dashboard/properties/${n.propertyId}`)) }
            : undefined,
        })
      ),
    ...alerts.map((a): AttentionItem => {
      const job = a.jobKey ? jobs.find((j) => j.id === a.jobKey) : undefined;
      const backupId = job && data.properties.find((p) => p.id === job.propertyId)?.backupCleanerId;
      const backupName = backupId && lookups.cleaners[backupId] ? lookups.cleaners[backupId].name : null;
      if (a.action === "suggestion" && job) {
        return {
          key: a.key,
          tone: a.severity,
          message: a.message,
          action: { label: "Accept", run: () => acceptSuggestion(job) },
          more: [
            ...(backupId && backupName ? [{ label: `Send to backup cleaner (${backupName})`, run: () => requestSend(job, backupId) }] : []),
            { label: "Ignore", run: () => ignoreSuggestion(job) },
          ],
        };
      }
      const label =
        a.action === "backup"
          ? `Send to backup${backupId && lookups.cleaners[backupId] ? ` (${lookups.cleaners[backupId].name})` : ""}`
          : a.action === "send"
            ? "Send now"
            : a.action === "assign"
              ? "Assign a cleaner"
              : job
                ? "View"
                : null;
      return { key: a.key, tone: a.severity, message: a.message, action: label ? { label, run: () => actOnAlert(a) } : undefined };
    }),
    ...notices.filter((n) => n.kind !== "sync_failing").map((n): AttentionItem => {
      const job = n.jobKey ? jobs.find((j) => j.id === n.jobKey) : undefined;
      return {
        key: `notice:${n.id}`,
        tone: "info",
        message: n.message,
        action: job ? { label: "View", run: () => openJob(job) } : undefined,
        onDismiss: () => mutate(() => dismissCleaningNotice(n.id)).catch(() => {}),
      };
    }),
  ];

  const panelJob = panel?.kind === "job" ? data.jobs.find((j) => j.id === panel.jobId) : undefined;
  const panelProperty =
    panel?.kind === "settings" ? data.properties.find((p) => p.id === panel.propertyId) : panelJob ? lookups.properties[panelJob.propertyId] : undefined;
  const addClean = (propertyId: string, date: string) => setPanel({ kind: "add", propertyId, date });
  const weekLabel = weekOffset === 0 ? "This week" : weekOffset === 1 ? "Next week" : weekOffset === -1 ? "Last week" : `${short(week[0])} – ${short(week[6])}`;
  const navButton = "w-10 h-10 flex items-center justify-center rounded-full text-gray-700 hover:bg-gray-100";

  return (
    <div className="space-y-5">
      {/* Header: title, week, actions */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div>
            <h2 className={sectionHeading}>{view === "calendar" ? "Calendar" : "Cleaning"}</h2>
            {view === "schedule" && (
              <p className="text-sm text-gray-500 mt-0.5">
                {short(week[0])} – {short(week[6])} {week[6].slice(0, 4)}
              </p>
            )}
          </div>
          <div role="tablist" aria-label="Cleaning Scheduler" className="inline-flex rounded-full bg-gray-100 p-1">
            {(["schedule", "calendar"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => onView?.(v)}
                className={`min-h-9 px-4 rounded-full text-sm font-display font-semibold ${view === v ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"}`}
              >
                {v === "schedule" ? "Schedule" : "Calendar"}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {view === "schedule" && (
          <>
          <div className="flex items-center rounded-full border border-gray-200 bg-white">
            <button type="button" onClick={() => setWeekOffset((w) => w - 1)} className={navButton} aria-label="Previous week">
              <ChevronLeft size={18} />
            </button>
            <span className="min-w-[6.5rem] text-center text-sm font-display font-semibold text-gray-900" aria-live="polite">
              {weekLabel}
            </span>
            <button type="button" onClick={() => setWeekOffset((w) => w + 1)} className={navButton} aria-label="Next week">
              <ChevronRight size={18} />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setWeekOffset(0)}
            disabled={weekOffset === 0}
            className="min-h-10 px-4 rounded-full border border-gray-200 bg-white text-sm font-display font-semibold text-gray-900 hover:bg-gray-50 disabled:opacity-40"
          >
            Today
          </button>
          </>
          )}
          <button
            type="button"
            onClick={() => linked.forEach((p) => syncProperty(p))}
            disabled={linked.length === 0 || syncingAny}
            className="inline-flex items-center gap-1.5 min-h-10 px-4 rounded-full border border-gray-200 bg-white text-sm font-display font-semibold text-gray-900 hover:bg-gray-50 disabled:opacity-40"
          >
            {syncingAny ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Sync all
          </button>
          <button
            type="button"
            onClick={() => setPanel({ kind: "cleaners" })}
            className="inline-flex items-center gap-1.5 min-h-10 px-4 rounded-full border border-gray-200 bg-white text-sm font-display font-semibold text-gray-900 hover:bg-gray-50"
          >
            <Users size={15} /> Cleaners
          </button>
          <button
            type="button"
            onClick={() => addClean(shownProperties[0]?.id ?? "", week[0] <= today && today <= week[6] ? today : week[0] > today ? week[0] : today)}
            disabled={shownProperties.length === 0}
            title={shownProperties.length === 0 ? "Add a property first" : undefined}
            className="inline-flex items-center gap-1.5 min-h-10 px-5 rounded-full bg-gray-900 text-white text-sm font-display font-semibold hover:bg-gray-800 disabled:opacity-40"
          >
            <Plus size={16} /> Add clean
          </button>
        </div>
      </div>

      <AttentionBar items={attention} />

      {latestUnread && lookups.properties[latestUnread.job.propertyId] && (
        <div role="status" className="rounded-xl bg-gray-900 text-white px-4 py-2.5 flex flex-wrap items-center gap-3">
          <MessageCircle size={16} className="shrink-0" />
          <p className="flex-1 min-w-[12rem] text-sm">
            <strong>{latestUnread.summary.latestName}</strong> sent you a message about{" "}
            <strong>{lookups.properties[latestUnread.job.propertyId].name}</strong>
            {latestUnread.summary.count > 1 && ` (${latestUnread.summary.count} new)`}
            {latestUnread.otherJobs > 0 &&
              `, plus messages on ${latestUnread.otherJobs} other ${latestUnread.otherJobs === 1 ? "job" : "jobs"}`}
          </p>
          <button
            onClick={() => setChatJobId(latestUnread.job.id)}
            className="shrink-0 bg-white text-gray-900 font-display font-semibold text-xs px-3.5 min-h-9 rounded-full hover:bg-gold-600"
          >
            Open chat
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 flex items-start gap-2.5 text-sm text-red-800">
          <AlertCircle size={16} className="shrink-0 mt-0.5" /> {error}
        </div>
      )}

      {!hostReady && <HostDetailsCard host={data.host} onSave={(host) => mutate(() => repo.saveHost(host))} />}

      {shownProperties.length === 0 ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
          No properties yet. Add one on the Properties page, with its Airbnb iCal link, to start scheduling cleans.
        </div>
      ) : view === "calendar" ? (
        <CalendarView
          properties={shownProperties}
          allProperties={data.properties}
          stays={data.stays}
          jobs={jobs}
          cleaners={lookups.cleaners}
          today={today}
          onOpenJob={(job) => setPanel({ kind: "job", jobId: job.id })}
          onOpenStay={(property, stay) => setPanel({ kind: "stay", propertyId: property.id, stay })}
          onOpenDay={(date) => setPanel({ kind: "day", date })}
        />
      ) : (
        <div className="space-y-4">
          {shownProperties.map((p) => (
            <PropertyWeek
              key={p.id}
              property={p}
              jobs={jobs.filter((j) => j.propertyId === p.id && j.date >= week[0] && j.date <= week[6])}
              bookings={data.bookings[p.id] ?? []}
              week={week}
              today={today}
              cleaners={lookups.cleaners}
              sync={sync[p.id]}
              unread={unread}
              conflicts={conflicts}
              doubleBooked={doubleBooked}
              onOpenJob={(job) => setPanel({ kind: "job", jobId: job.id })}
              onAddClean={addClean}
              onSettings={(property) => setPanel({ kind: "settings", propertyId: property.id })}
              onSync={syncProperty}
            />
          ))}
        </div>
      )}

      {view === "schedule" && <Legend />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <UsageBadge usage={emailUsage.usage} />
        {notConfigured && <p className="text-xs text-gray-400">Cleaner responses aren&apos;t connected yet (Supabase keys missing).</p>}
      </div>

      {panel?.kind === "job" && panelJob && (
        <SidePanel
          title={panelProperty?.name ?? "Clean"}
          subtitle={formatDate(panelJob.date)}
          onClose={() => setPanel(null)}
        >
          <JobDetails
            key={`${panelJob.id}:${panel.edit ? 1 : 0}`}
            job={panelJob}
            startEditing={panel.edit}
            properties={lookups.properties}
            cleaners={lookups.cleaners}
            send={send}
            hostReady={hostReady}
            responses={responses}
            unread={unread}
            conflicts={conflicts}
            doubleBooked={doubleBooked}
            allJobs={data.jobs}
            onMessage={(job) => setChatJobId(job.id)}
            onToggleDone={toggleDone}
            onSend={(job) => requestSend(job)}
            onSendTo={(job, cleanerId) => requestSend(job, cleanerId)}
            onCancel={cancelJob}
            onUpdate={updateJob}
            bookings={data.bookings[panelJob.propertyId] ?? []}
            suggestion={panelJob.confirmStatus === "declined" ? data.suggestions[panelJob.id] : undefined}
            onAcceptSuggestion={(job) => acceptSuggestion(job)}
            onIgnoreSuggestion={ignoreSuggestion}
            onMarkConfirmed={markConfirmed}
          />
        </SidePanel>
      )}

      {panel?.kind === "day" && (
        <SidePanel title={formatDate(panel.date)} subtitle={panel.date === today ? "Today" : undefined} onClose={() => setPanel(null)} sheet>
          <DayDetails
            date={panel.date}
            properties={shownProperties}
            allProperties={data.properties}
            stays={data.stays}
            jobs={jobs.filter((j) => j.status !== "cancelled")}
            cleaners={lookups.cleaners}
            onOpenJob={(job) => setPanel({ kind: "job", jobId: job.id })}
            onOpenStay={(property, stay) => setPanel({ kind: "stay", propertyId: property.id, stay })}
          />
        </SidePanel>
      )}

      {panel?.kind === "stay" && lookups.properties[panel.propertyId] && (
        <SidePanel title={lookups.properties[panel.propertyId].name} subtitle={panel.stay.kind === "blocked" ? "Blocked dates" : "Guest stay"} onClose={() => setPanel(null)}>
          <StayDetails
            stay={panel.stay}
            property={lookups.properties[panel.propertyId]}
            today={today}
            clean={jobs.find((j) => j.propertyId === panel.propertyId && j.status !== "cancelled" && (j.bookingUid === panel.stay.uid || (panel.stay.kind === "reserved" && j.source === "ical" && j.date === panel.stay.end)))}
            cleaners={lookups.cleaners}
            onOpenClean={(job) => setPanel({ kind: "job", jobId: job.id })}
          />
        </SidePanel>
      )}

      {panel?.kind === "add" && (
        <SidePanel title="Add clean" onClose={() => setPanel(null)}>
          <ManualJobForm
            key={`${panel.propertyId}:${panel.date}`}
            initial={null}
            preset={{ propertyId: panel.propertyId, date: panel.date }}
            properties={shownProperties}
            cleaners={data.cleaners}
            hostReady={hostReady}
            onSave={async (job) => {
              await mutate(() => repo.saveManualJob(job));
              setPanel(null);
            }}
            onSaveAndSend={async (job) => {
              if (await saveAndSendManual(job)) setPanel(null);
            }}
            onCancel={() => setPanel(null)}
          />
        </SidePanel>
      )}

      {panel?.kind === "settings" && panelProperty && (
        <SidePanel title="Cleaning settings" subtitle={panelProperty.name} onClose={() => setPanel(null)}>
          <CleaningSettings key={panelProperty.id} property={panelProperty} cleaners={data.cleaners} onSave={saveProperty} defaultOpen />
        </SidePanel>
      )}

      {panel?.kind === "cleaners" && (
        <SidePanel title="Cleaners" onClose={() => setPanel(null)}>
          <div className="space-y-5">
            <CleanersManager
              cleaners={data.cleaners}
              onSave={(cleaner) => mutate(() => repo.saveCleaner(cleaner))}
              onDelete={(id) => mutate(() => repo.deleteCleaner(id))}
            />
            <HostDetailsCard host={data.host} onSave={(host) => mutate(() => repo.saveHost(host))} />
          </div>
        </SidePanel>
      )}

      {(() => {
        const job = chatJobId ? data.jobs.find((j) => j.id === chatJobId) : undefined;
        const property = job ? lookups.properties[job.propertyId] : undefined;
        const cleaner = job?.cleanerId ? lookups.cleaners[job.cleanerId] : undefined;
        if (!job || !property || !cleaner || !hostReady) return null;
        return (
          <ChatPanel
            key={job.id}
            job={job}
            property={property}
            cleaner={cleaner}
            host={data.host!}
            onClose={() => setChatJobId(null)}
            onSent={recordChat}
            emailUsage={emailUsage.usage}
            onEmailed={emailUsage.refresh}
          />
        );
      })()}

      {pendingAccept && (
        <ConfirmDialog
          title={pendingAccept.blocked ? `The clean can't move to ${pendingAccept.when}` : `Move the clean to ${pendingAccept.when}?`}
          icon={CalendarClock}
          confirmLabel="Accept anyway"
          onCancel={() => setPendingAccept(null)}
          onConfirm={pendingAccept.blocked ? undefined : () => acceptSuggestion(pendingAccept.job, true)}
        >
          {pendingAccept.blocked ? <p>{pendingAccept.blocked}</p> : pendingAccept.warnings.map((w) => <p key={w}>{w}</p>)}
        </ConfirmDialog>
      )}

      {pendingSend && (
        <ConfirmSendDialog cleaner={pendingSend.cleaner} onCancel={() => answerSend(false)} onSend={() => answerSend(true)} />
      )}
    </div>
  );
}
