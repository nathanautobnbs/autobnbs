"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, AlertTriangle, BellRing, HelpCircle, Info, Loader2, MessageCircle, X } from "lucide-react";
import { cleaningRepository as repo } from "@/lib/cleaning/repository";
import { cleaningJobAction, dismissCleaningNotice } from "@/lib/cleaning/supabaseRepository";
import { buildStays, cleanerConflicts, cleaningAlerts, overlappingStays, type CleaningAlert } from "@/lib/cleaning/jobs";
import { saveProperty as savePropertyRow, syncPropertyCalendar } from "@/lib/cleaning/properties";
import type { Cleaner, CleaningData, CleaningJob, ManualJob, SchedulerProperty } from "@/lib/cleaning/types";
import JobsPanel, { type JobPatch, type SendState } from "./JobsPanel";
import PropertySettings, { type SyncState } from "./PropertySettings";
import CleanersManager from "./CleanersManager";
import HostDetailsCard, { isHostComplete } from "./HostDetailsCard";
import ConfirmSendDialog from "./ConfirmSendDialog";
import ChatPanel from "./ChatPanel";
import { useUnreadMessages } from "./UnreadMessages";
import { usePlan } from "../PlanContext";
import { usePropertySelection } from "../PropertyContext";
import UsageBadge, { useUsage } from "../usage/UsageBadge";

export default function CleaningScheduler() {
  const [data, setData] = useState<CleaningData | null>(null);
  const [sync, setSync] = useState<Record<string, SyncState>>({});
  const [send, setSend] = useState<Record<string, SendState>>({});
  const [error, setError] = useState<string | null>(null);
  // The open "Send this cleaning job to …?" dialog, resolved with the answer.
  const [pendingSend, setPendingSend] = useState<{ cleaner: Cleaner; resolve: (send: boolean) => void } | null>(null);
  // The job whose chat panel is open.
  const [chatJobId, setChatJobId] = useState<string | null>(null);
  // The job whose editor is open.
  const [editingJobId, setEditingJobId] = useState<string | null>(null);
  const { unread } = useUnreadMessages();
  const { propertyLimit, openBilling } = usePlan();
  // The property switcher: one property's cleans, or all of them.
  const { selectedId, refresh: refreshSwitcher } = usePropertySelection();
  // Job and chat emails to cleaners are limited per month (counted by the server).
  const emailUsage = useUsage("emails");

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
  const stays = useMemo(() => (data ? buildStays(shownProperties, data.bookings) : []), [data, shownProperties]);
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
        ? cleaningAlerts({ jobs, properties: shownProperties, cleaners: data.cleaners, bookings: data.bookings })
        : [],
    [data, jobs, shownProperties]
  );
  const notices = useMemo(
    () => (data?.notices ?? []).filter((n) => !n.propertyId || shownIds.has(n.propertyId)),
    [data, shownIds]
  );

  // From an alert email's "Send to backup cleaner" button
  // (/dashboard?section=cleaning&backup=<job>): offer it straight away.
  const backupHandled = useRef(false);
  useEffect(() => {
    if (!data || backupHandled.current) return;
    backupHandled.current = true;
    const key = new URLSearchParams(window.location.search).get("backup");
    if (!key) return;
    window.history.replaceState(null, "", "/dashboard?section=cleaning");
    const job = data.jobs.find((j) => j.id === key && j.status === "scheduled");
    const property = job && data.properties.find((p) => p.id === job.propertyId);
    if (job && property?.backupCleanerId) requestSend(job, property.backupCleanerId);
    // Runs once, when the schedule first loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const actOnAlert = (alert: CleaningAlert) => {
    const job = alert.jobKey ? jobs.find((j) => j.id === alert.jobKey) : undefined;
    if (!job) return;
    const property = data?.properties.find((p) => p.id === job.propertyId);
    if (alert.action === "backup" && property?.backupCleanerId) return requestSend(job, property.backupCleanerId);
    if (alert.action === "send") return requestSend(job);
    // Assign: open the clean's editor.
    setEditingJobId(job.id);
    requestAnimationFrame(() => document.getElementById(`job-${job.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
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

  return (
    <div className="space-y-6">
      {latestUnread && lookups.properties[latestUnread.job.propertyId] && (
        <div
          role="status"
          className="rounded-2xl bg-gray-900 text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3 shadow-lg"
        >
          <MessageCircle size={20} className="shrink-0" />
          <p className="flex-1 text-sm">
            <strong>{latestUnread.summary.latestName}</strong> sent you a message about{" "}
            <strong>{lookups.properties[latestUnread.job.propertyId].name}</strong>
            {latestUnread.summary.count > 1 && ` (${latestUnread.summary.count} new)`}
            {latestUnread.otherJobs > 0 &&
              `, plus messages on ${latestUnread.otherJobs} other ${latestUnread.otherJobs === 1 ? "job" : "jobs"}`}
          </p>
          <button
            onClick={() => setChatJobId(latestUnread.job.id)}
            className="self-start sm:self-auto shrink-0 bg-white text-gray-900 font-display font-semibold text-sm px-4 py-2 rounded-full hover:bg-gold-600"
          >
            Open chat
          </button>
        </div>
      )}

      <CleaningAlerts
        alerts={alerts}
        notices={notices}
        cleaners={lookups.cleaners}
        properties={data.properties}
        jobs={jobs}
        onAct={actOnAlert}
        onDismiss={(id) => mutate(() => dismissCleaningNotice(id)).catch(() => {})}
      />

      <ICalHelp />

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 flex items-start gap-2.5 text-sm text-red-800">
          <AlertCircle size={16} className="shrink-0 mt-0.5" /> {error}
        </div>
      )}

      <UsageBadge usage={emailUsage.usage} className="-mb-2" />
      <JobsPanel
        jobs={jobs}
        stays={stays}
        onSaveManual={(job) => mutate(() => repo.saveManualJob(job))}
        onSaveAndSendManual={saveAndSendManual}
        hostReady={isHostComplete(data.host)}
        properties={lookups.properties}
        cleaners={lookups.cleaners}
        send={send}
        conflicts={conflicts}
        doubleBooked={doubleBooked}
        editingJobId={editingJobId}
        setEditingJobId={setEditingJobId}
        onToggleDone={toggleDone}
        onSend={(job) => requestSend(job)}
        onSendTo={(job, cleanerId) => requestSend(job, cleanerId)}
        onCancel={cancelJob}
        onUpdate={updateJob}
        unread={unread}
        onMessage={(job) => setChatJobId(job.id)}
      />

      <HostDetailsCard host={data.host} onSave={(host) => mutate(() => repo.saveHost(host))} />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        <PropertySettings
          properties={data.properties}
          cleaners={data.cleaners}
          bookings={data.bookings}
          sync={sync}
          onSave={saveProperty}
          onDelete={(id) => mutate(() => repo.deleteProperty(id))}
          onSync={syncProperty}
          propertyLimit={propertyLimit}
          onUpgrade={openBilling}
        />
        <CleanersManager
          cleaners={data.cleaners}
          onSave={(cleaner) => mutate(() => repo.saveCleaner(cleaner))}
          onDelete={(id) => mutate(() => repo.deleteCleaner(id))}
        />
      </div>

      {(() => {
        const job = chatJobId ? jobs.find((j) => j.id === chatJobId) : undefined;
        const property = job ? lookups.properties[job.propertyId] : undefined;
        const cleaner = job?.cleanerId ? lookups.cleaners[job.cleanerId] : undefined;
        if (!job || !property || !cleaner || !isHostComplete(data.host)) return null;
        return (
          <ChatPanel
            key={job.id}
            job={job}
            property={property}
            cleaner={cleaner}
            host={data.host}
            onClose={() => setChatJobId(null)}
            onSent={recordChat}
            emailUsage={emailUsage.usage}
            onEmailed={emailUsage.refresh}
          />
        );
      })()}

      {pendingSend && (
        <ConfirmSendDialog
          cleaner={pendingSend.cleaner}
          onCancel={() => answerSend(false)}
          onSend={() => answerSend(true)}
        />
      )}
    </div>
  );
}

// Everything about upcoming cleans that needs the host: problems worked
// out from the schedule (unconfirmed, declined, no cleaner, won't fit,
// double bookings, cleaner clashes), then notices from the calendar sync
// (cancelled, moved...), which stay until dismissed.
function CleaningAlerts({
  alerts,
  notices,
  cleaners,
  properties,
  jobs,
  onAct,
  onDismiss,
}: {
  alerts: CleaningAlert[];
  notices: CleaningData["notices"];
  cleaners: Record<string, Cleaner>;
  properties: SchedulerProperty[];
  jobs: CleaningJob[];
  onAct: (alert: CleaningAlert) => void;
  onDismiss: (id: number) => void;
}) {
  if (alerts.length === 0 && notices.length === 0) return null;
  const actionLabel = (a: CleaningAlert) => {
    if (a.action === "backup") {
      const job = jobs.find((j) => j.id === a.jobKey);
      const backup = properties.find((p) => p.id === job?.propertyId)?.backupCleanerId;
      return `Send to backup${backup && cleaners[backup] ? ` (${cleaners[backup].name})` : ""}`;
    }
    if (a.action === "send") return "Send now";
    if (a.action === "assign") return "Assign a cleaner";
    return null;
  };
  return (
    <section aria-label="Cleaning alerts" className="space-y-2">
      {alerts.map((a) => {
        const label = actionLabel(a);
        const danger = a.severity === "danger";
        return (
          <div
            key={a.key}
            role={danger ? "alert" : "status"}
            className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2.5 text-sm ${
              danger ? "bg-red-50 border-red-200 text-red-900" : "bg-amber-50 border-amber-200 text-amber-900"
            }`}
          >
            {danger ? <AlertTriangle size={16} className="shrink-0" /> : <BellRing size={16} className="shrink-0" />}
            <p className="flex-1">{a.message}</p>
            {label && (
              <button
                onClick={() => onAct(a)}
                className={`self-start sm:self-auto shrink-0 font-display font-semibold text-xs px-3.5 py-2 rounded-full ${
                  danger ? "bg-red-600 text-white hover:bg-red-700" : "bg-gray-900 text-white hover:bg-gray-800"
                }`}
              >
                {label}
              </button>
            )}
          </div>
        );
      })}
      {notices.map((n) => (
        <div
          key={n.id}
          role="status"
          className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 flex items-start gap-2.5 text-sm text-sky-950"
        >
          <Info size={16} className="shrink-0 mt-0.5" />
          <p className="flex-1">{n.message}</p>
          <button
            onClick={() => onDismiss(n.id)}
            className="-m-2 p-2 shrink-0 text-sky-700 hover:text-sky-950"
            aria-label="Dismiss"
          >
            <X size={16} />
          </button>
        </div>
      ))}
    </section>
  );
}

export function ICalHelp() {
  return (
    <details className="group rounded-2xl bg-gold-600 border border-pink-200 px-6 py-4">
      <summary className="flex items-center gap-3 cursor-pointer list-none text-sm font-semibold text-gray-900">
        <HelpCircle size={18} className="shrink-0" />
        Where do I find my Airbnb iCal link?
        <span className="ml-auto text-xs font-normal text-gray-600 group-open:hidden">Show</span>
        <span className="ml-auto text-xs font-normal text-gray-600 hidden group-open:inline">Hide</span>
      </summary>
      <div className="mt-3 pl-[30px] text-sm text-gray-700 space-y-2">
        <ol className="list-decimal pl-4 space-y-1">
          <li>On Airbnb (desktop), go to <strong>Listings</strong> and open the listing.</li>
          <li>
            Open the <strong>Availability</strong> settings and choose <strong>Connect calendars</strong> (under
            calendar sync).
          </li>
          <li>
            Copy the <strong>Airbnb calendar link</strong> it gives you. It ends in <code>.ics</code>, e.g.{" "}
            <code className="break-all">https://www.airbnb.co.nz/calendar/ical/12345678.ics?s=…</code>
          </li>
        </ol>
        <p className="text-xs text-gray-600">
          Paste it into the property below. We check it every hour and keep your cleans up to date. Treat it like a
          password: anyone with the link can see your booked dates.
        </p>
      </div>
    </details>
  );
}
