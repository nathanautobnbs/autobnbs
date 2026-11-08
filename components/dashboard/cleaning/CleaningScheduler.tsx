"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, HelpCircle, Loader2, MessageCircle } from "lucide-react";
import { cleaningRepository as repo } from "@/lib/cleaning/repository";
import { buildJobs, buildStays, manualJobId } from "@/lib/cleaning/jobs";
import { saveProperty as savePropertyRow, syncPropertyCalendar } from "@/lib/cleaning/properties";
import type { Cleaner, CleaningData, CleaningJob, ManualJob, SchedulerProperty } from "@/lib/cleaning/types";
import JobsPanel, { type SendState } from "./JobsPanel";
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

  // Wraps every write so a storage failure shows up instead of vanishing.
  const mutate = useCallback(
    async (write: () => Promise<void>) => {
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

  // Auto-sync every linked property once, as soon as saved data is loaded.
  const autoSynced = useRef(false);
  useEffect(() => {
    if (!data || autoSynced.current) return;
    autoSynced.current = true;
    data.properties.forEach((p) => p.icalUrl && syncProperty(p));
  }, [data, syncProperty]);

  const saveProperty = (property: SchedulerProperty) =>
    mutate(() => savePropertyRow(property, data?.properties.find((p) => p.id === property.id)));

  const toggleDone = (job: CleaningJob) => {
    const current = data?.statuses[job.id];
    mutate(() =>
      repo.saveJobStatus({ ...current, jobId: job.id, done: !current?.done, sentAt: current?.sentAt ?? null })
    ).catch(() => {});
  };

  const askToSend = (cleaner: Cleaner) =>
    new Promise<boolean>((resolve) => setPendingSend({ cleaner, resolve }));

  const answerSend = (send: boolean) => {
    pendingSend?.resolve(send);
    setPendingSend(null);
  };

  // Reads fresh data from the repository rather than render state, so a
  // job saved a moment earlier (Send to cleaner in the form) is current.
  const sendToCleaner = async (job: CleaningJob) => {
    const current = await repo.load();
    const property = current.properties.find((p) => p.id === job.propertyId);
    const cleaner = current.cleaners.find((c) => c.id === job.cleanerId);
    const host = current.host;
    if (!property?.address || !cleaner || !isHostComplete(host)) return;

    setSend((s) => ({ ...s, [job.id]: { status: "sending" } }));
    try {
      const res = await fetch("/api/cleaning/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: job.id,
          cleanerName: cleaner.name,
          cleanerEmail: cleaner.email,
          propertyName: property.name,
          propertyAddress: property.address,
          propertyNotes: property.notes,
          kind: job.source,
          date: job.date,
          time: job.time,
          jobNote: job.note,
          nextCheckIn: job.nextCheckIn,
          host,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || `Sending failed (${res.status}).`);

      const status = current.statuses[job.id];
      await mutate(() =>
        repo.saveJobStatus({ ...status, jobId: job.id, done: status?.done ?? false, sentAt: new Date().toISOString() })
      );
      setSend((s) => {
        const next = { ...s };
        delete next[job.id];
        return next;
      });
    } catch (err) {
      setSend((s) => ({
        ...s,
        [job.id]: { status: "error", error: err instanceof Error ? err.message : "Sending failed." },
      }));
    } finally {
      emailUsage.refresh();
    }
  };

  // "Send to cleaner" on an existing job: confirm, then send.
  const requestSend = async (job: CleaningJob) => {
    const cleaner = data?.cleaners.find((c) => c.id === job.cleanerId);
    if (!cleaner || !(await askToSend(cleaner))) return;
    await sendToCleaner(job);
  };

  // "Send to cleaner" in the manual clean form: confirm, save, then send.
  // Resolves false if the host cancelled (the form stays open). A send
  // failure after saving shows on the job's row, like any other send.
  const saveAndSendManual = async (manual: ManualJob): Promise<boolean> => {
    const cleaner = data?.cleaners.find((c) => c.id === manual.cleanerId);
    if (!cleaner || !(await askToSend(cleaner))) return false;
    await mutate(() => repo.saveManualJob(manual));
    const fresh = await repo.load();
    const job = buildJobs(fresh.properties, fresh.bookings, fresh.manualJobs).find(
      (j) => j.id === manualJobId(manual.id)
    );
    if (job) await sendToCleaner(job);
    return true;
  };

  // Only the selected property's, unless "All properties" is selected.
  const shownProperties = useMemo(
    () => (data?.properties ?? []).filter((p) => !selectedId || p.id === selectedId),
    [data, selectedId]
  );
  const jobs = useMemo(
    () => (data ? buildJobs(shownProperties, data.bookings, data.manualJobs.filter((j) => shownProperties.some((p) => p.id === j.propertyId))) : []),
    [data, shownProperties]
  );
  const stays = useMemo(() => (data ? buildStays(shownProperties, data.bookings) : []), [data, shownProperties]);
  // Remember that a job has a chat, so the dashboard keeps checking it for
  // replies even if the job was never sent with "Send to cleaner".
  const recordChat = (job: CleaningJob) => {
    mutate(async () => {
      const { statuses } = await repo.load();
      const status = statuses[job.id];
      await repo.saveJobStatus({
        ...status,
        jobId: job.id,
        done: status?.done ?? false,
        sentAt: status?.sentAt ?? null,
        chatAt: new Date().toISOString(),
      });
    }).catch(() => {});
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
        manualJobs={data.manualJobs}
        onSaveManual={(job) => mutate(() => repo.saveManualJob(job))}
        onSaveAndSendManual={saveAndSendManual}
        hostReady={isHostComplete(data.host)}
        onDeleteManual={(id) => mutate(() => repo.deleteManualJob(id))}
        properties={lookups.properties}
        cleaners={lookups.cleaners}
        statuses={data.statuses}
        send={send}
        onToggleDone={toggleDone}
        onSend={requestSend}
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
          Paste it into the property below. Treat it like a password: anyone with the link can see your booked dates.
        </p>
      </div>
    </details>
  );
}
