"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Flame,
  Image as ImageIcon,
  Loader2,
  MapPin,
  MessageSquareText,
  PartyPopper,
  Pencil,
  RefreshCw,
  Route,
  Sparkles,
  Trash2,
  Unplug,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { cleaningRepository } from "@/lib/cleaning/repository";
import { nextCheckIn, saveProperty, syncPropertyCalendar } from "@/lib/cleaning/properties";
import { formatDate, formatDateTime, formatTime, todayISO } from "@/lib/cleaning/dates";
import type { Cleaner, CleaningJob, SchedulerProperty } from "@/lib/cleaning/types";
import { guestRepliesRepository } from "@/lib/guest-replies/repository";
import { houseInfoCompleteness } from "@/lib/guest-replies/houseInfoSections";
import { FLAG_LABELS } from "@/lib/guest-replies/types";
import { listingVersions, versionTitle, type ListingVersion } from "@/lib/listing/versionRepository";
import { areaOf } from "@/lib/properties/labels";
import { coverPhotoUrl, propertyPhotos, propertyVideos, photoPath, shownVersion, signedUrl, type SavedVideo } from "@/lib/properties/media";
import { currentUserId } from "@/lib/supabase/browser";
import { EVENTS_LIVE } from "@/lib/events/config";
import { searchEvents } from "@/lib/events/source";
import { busiestDates, demandByDate, type DayDemand } from "@/lib/events/demand";
import { useGuestReplies } from "../guests/GuestRepliesContext";
import { usePropertySelection } from "../PropertyContext";
import { CleaningSettings, syncedAgo } from "../cleaning/PropertySettings";
import { sectionHeading, smallButton } from "../cleaning/ui";
import { FittedVideo } from "../FittedVideo";
import PropertyForm, { type CalendarCleansDecision } from "./PropertyForm";
import { cleaningJobAction } from "@/lib/cleaning/supabaseRepository";
import { CoHostSteps } from "../guests/ConnectionsPanel";
import { FRESH_LINK_STEPS, showsSyncFailed } from "@/lib/cleaning/syncHealth";
import NightlyRate from "./NightlyRate";
import { StatusDot, calendarStatus, guestStatus, type Status } from "./status";

// /dashboard/properties/<id>: everything about one property. Its details,
// cleaning set-up and guest replies are edited here; each section links
// into its tool (already switched to this property).

type Tool = "cleaning" | "listing" | "images" | "walkthrough" | "events" | "guests" | "properties";

type Load<T> = { status: "loading" } | { status: "error"; error: string } | { status: "done"; data: T };

// Runs a load when the property changes, as a status the cards can show.
function useLoad<T>(load: () => Promise<T>, key: string): Load<T> {
  const [state, setState] = useState<Load<T>>({ status: "loading" });
  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    load()
      .then((data) => !cancelled && setState({ status: "done", data }))
      .catch((err) => !cancelled && setState({ status: "error", error: err instanceof Error ? err.message : "Couldn't load this." }));
    return () => {
      cancelled = true;
    };
    // The loaders close over the property, which `key` stands for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}

const UPCOMING_CLEANS = 5;
const PHOTOS_SHOWN = 6;

type Cleans = { jobs: CleaningJob[]; cleaners: Cleaner[]; nextCheckIn: string | null };
type Photos = { cover: string | null; thumbs: { id: string; url: string; name: string }[]; total: number };
type Videos = { latest: (SavedVideo & { src: string | null }) | null; total: number };

const selectClass =
  "w-full rounded-lg border border-pink-200 px-2.5 py-1.5 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-gray-900/20";

export default function PropertyProfile({
  property,
  onOpenTool,
  onDeleted,
}: {
  property: SchedulerProperty;
  onOpenTool: (tool: Tool) => void;
  onDeleted: () => void;
}) {
  const id = property.id;
  const { refresh: refreshProperties } = usePropertySelection();
  const { snapshot, settings } = useGuestReplies();
  const [sync, setSync] = useState<{ status: "idle" | "syncing" | "error"; error?: string }>({ status: "idle" });
  const [cleansKey, setCleansKey] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);

  const cleans = useLoad<Cleans>(async () => {
    const data = await cleaningRepository.load();
    const today = todayISO();
    const jobs = data.jobs
      .filter((j) => j.propertyId === id && j.status === "scheduled" && j.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, UPCOMING_CLEANS);
    return { jobs, cleaners: data.cleaners, nextCheckIn: nextCheckIn(data.bookings[id], today) };
  }, `${id}:${cleansKey}`);

  const photos = useLoad<Photos>(async () => {
    const list = await propertyPhotos.list(id);
    // No saved photos: the walkthrough's first photo, if there is one.
    if (list.length === 0) return { cover: await coverPhotoUrl(id).catch(() => null), thumbs: [], total: 0 };
    const userId = await currentUserId();
    const urls = await propertyPhotos.signedFor(list.slice(0, PHOTOS_SHOWN));
    const thumbs = list
      .slice(0, PHOTOS_SHOWN)
      .map((p) => ({ id: p.id, name: p.name, url: urls[photoPath(userId, id, p.id, shownVersion(p))] }))
      .filter((t) => t.url);
    return { cover: thumbs[0]?.url ?? null, thumbs, total: list.length };
  }, id);

  const videos = useLoad<Videos>(async () => {
    const list = (await propertyVideos.list(id)).filter((v) => v.status === "succeeded");
    const latest = list[0];
    if (!latest) return { latest: null, total: 0 };
    const src = latest.videoPath ? await signedUrl(latest.videoPath).catch(() => null) : null;
    return { latest: { ...latest, src }, total: list.length };
  }, id);

  const listing = useLoad<ListingVersion | null>(() => listingVersions.latest(id), id);
  const houseInfo = useLoad(async () => houseInfoCompleteness(await guestRepliesRepository.loadHouseInfo(id)), id);

  const location = property.address || areaOf(property);
  const events = useLoad<DayDemand[] | null>(async () => {
    if (!EVENTS_LIVE || !location) return null;
    const result = await searchEvents({ location, radiusKm: 25, days: 60 });
    return result ? busiestDates(demandByDate(result.events, result.from, result.to), 3) : [];
  }, `${id}:${location}`);

  // Saves a change to this property; every tool's list follows it.
  // With `calendarCleans` (the calendar link was replaced or removed), the
  // old calendar's upcoming cleans are then cancelled or kept, before the
  // new link syncs (lib/cleaning/server/engine.ts settleCalendarCleans).
  const save = async (next: SchedulerProperty, opts?: { calendarCleans?: CalendarCleansDecision }) => {
    try {
      await saveProperty(next, property);
      if (opts?.calendarCleans) {
        await cleaningJobAction({ action: "calendar_cleans", propertyId: id, decision: opts.calendarCleans });
        setCleansKey((k) => k + 1);
      }
      setSaveError(null);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Couldn't save your changes.");
      throw err;
    } finally {
      await refreshProperties().catch(() => {});
    }
  };

  // The upcoming cleans from the property's calendar (not ones the host added).
  const countCalendarCleans = async () => {
    const data = await cleaningRepository.load();
    const today = todayISO();
    return data.jobs.filter((j) => j.propertyId === id && j.source === "ical" && j.status === "scheduled" && j.bookingUid && j.date >= today).length;
  };

  const runSync = async (p: SchedulerProperty = property) => {
    if (!p.icalUrl) return;
    setSync({ status: "syncing" });
    try {
      await syncPropertyCalendar(p);
      setSync({ status: "idle" });
    } catch (err) {
      setSync({ status: "error", error: err instanceof Error ? err.message : "Sync failed." });
    }
    setCleansKey((k) => k + 1);
    await refreshProperties().catch(() => {});
  };

  const connected = snapshot?.connections[id] === "connected";
  const needsYou = (snapshot?.conversations ?? []).filter((c) => c.propertyId === id && c.flag);
  const unanswered = (snapshot?.unanswered ?? []).filter((q) => q.propertyId === id);
  const ai = settings[id];
  const syncing = sync.status === "syncing";
  // The server's flag (cleared by a good sync, which refreshes the property).
  const failing = showsSyncFailed(property) && !syncing;
  const syncError = sync.status === "error" ? sync.error : failing ? property.lastSyncError : null;

  const cleaner = cleans.status === "done" ? cleans.data.cleaners.find((c) => c.id === property.defaultCleanerId) : undefined;
  const statusLines: Status[] = [
    calendarStatus(property),
    ...(cleans.status === "done" ? [cleaner ? { ok: true, label: `Cleaner: ${cleaner.name}` } : { ok: false, label: "No cleaner set" }] : []),
    ...(guestStatus(id, snapshot) ? [guestStatus(id, snapshot)!] : []),
    ...(houseInfo.status === "done"
      ? [{ ok: houseInfo.data.filled === houseInfo.data.total, label: `House info ${houseInfo.data.filled} of ${houseInfo.data.total} sections` }]
      : []),
  ];

  return (
    <div className="space-y-6">
      {/* At a glance */}
      <section className="rounded-2xl border border-gray-200 bg-white overflow-hidden grid grid-cols-1 md:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <div className="relative aspect-[16/10] md:aspect-auto md:min-h-[240px] bg-gold-gradient">
          {photos.status === "done" && photos.data.cover ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed storage link
            <img src={photos.data.cover} alt={`${property.name} cover photo`} className="absolute inset-0 w-full h-full object-cover" />
          ) : (
            <button
              type="button"
              onClick={() => onOpenTool("images")}
              className="absolute inset-0 w-full h-full flex flex-col items-center justify-center gap-2 text-sm text-gray-600 hover:bg-white/30"
            >
              {photos.status === "loading" ? (
                <Loader2 size={22} className="animate-spin" />
              ) : (
                <>
                  <ImageIcon size={26} />
                  Add photos in the Image Refinery
                </>
              )}
            </button>
          )}
        </div>
        <div className="p-6 space-y-4 min-w-0">
          <div>
            <p className="font-display font-bold text-xl text-gray-900 break-words">{property.name}</p>
            <p className="flex items-start gap-1.5 text-sm text-gray-500 mt-1">
              <MapPin size={15} className="shrink-0 mt-0.5" />
              <span className="break-words">
                {property.address || "No address yet"}
                {property.propertyType && ` · ${property.propertyType}`}
              </span>
            </p>
          </div>
          <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
            {statusLines.map((l) => (
              <li key={l.label} className="flex items-center gap-2 min-w-0">
                <StatusDot ok={l.ok} />
                <span className="text-gray-700 truncate">{l.label}</span>
              </li>
            ))}
          </ul>
          {cleans.status === "done" && (
            <p className="text-sm text-gray-700 border-t border-gray-100 pt-3">
              {cleans.data.nextCheckIn ? (
                <>
                  Next check-in <span className="font-semibold text-gray-900">{formatDate(cleans.data.nextCheckIn)}</span>
                </>
              ) : (
                "No check-ins coming up"
              )}
            </p>
          )}
        </div>
      </section>

      {/* Quick links */}
      <nav aria-label="Tools for this property" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {(
          [
            ["cleaning", "Cleaning", CalendarCheck],
            ["guests", "Guest replies", MessageSquareText],
            ["listing", "Listing", Sparkles],
            ["images", "Photos", ImageIcon],
            ["walkthrough", "Walkthrough", Route],
            ["events", "Events", PartyPopper],
          ] as [Tool, string, LucideIcon][]
        ).map(([tool, label, Icon]) => (
          <button
            key={tool}
            type="button"
            onClick={() => onOpenTool(tool)}
            className="rounded-2xl border border-gray-200 bg-white min-h-12 px-3 py-3 flex flex-col items-center justify-center gap-1.5 text-xs font-display font-semibold text-gray-900 hover:bg-gold-600"
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </nav>

      {saveError && (
        <p role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 flex items-start gap-2.5 text-sm text-red-800">
          <AlertCircle size={16} className="shrink-0 mt-0.5" /> {saveError}
        </p>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        <Card title="Details" icon={Pencil} id="details">
          {failing && (
            <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle size={15} className="shrink-0" /> Calendar sync failed
              </p>
              {property.lastSyncError && <p className="mt-1">{property.lastSyncError}</p>}
              <p className="mt-2">New bookings won&apos;t get cleans until it&apos;s fixed. To get a fresh link:</p>
              <ol className="mt-1 list-decimal pl-5 space-y-0.5">
                {FRESH_LINK_STEPS.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </div>
          )}
          <PropertyForm key={id} property={property} onSave={save} onSync={(p) => runSync(p)} countCalendarCleans={countCalendarCleans} />
        </Card>

        <Card title="Cleaning" icon={CalendarCheck} id="cleaning" onOpen={() => onOpenTool("cleaning")} openLabel="Cleaning Scheduler">
          <Loaded state={cleans}>
            {({ jobs, cleaners }) => (
              <div className="space-y-4">
                <label className="block text-sm">
                  <span className="block text-gray-600 font-medium mb-1.5">Default cleaner</span>
                  <select
                    value={property.defaultCleanerId ?? ""}
                    onChange={(e) => save({ ...property, defaultCleanerId: e.target.value || null }).catch(() => {})}
                    className={selectClass}
                  >
                    <option value="">Not assigned</option>
                    {cleaners.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  {cleaners.length === 0 && (
                    <span className="block text-xs text-gray-500 mt-1">
                      Add your cleaners in the{" "}
                      <button type="button" onClick={() => onOpenTool("cleaning")} className="underline hover:text-gray-900">
                        Cleaning Scheduler
                      </button>{" "}
                      first.
                    </span>
                  )}
                </label>

                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <button
                    type="button"
                    onClick={() => runSync()}
                    disabled={!property.icalUrl || syncing}
                    className={`${smallButton} bg-gray-900 text-white hover:bg-gray-800`}
                  >
                    {syncing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                    {syncing ? "Syncing…" : "Sync now"}
                  </button>
                  {syncError ? (
                    <span className="flex items-start gap-1.5 text-xs text-red-700">
                      <AlertCircle size={13} className="shrink-0 mt-px" /> {syncError}
                    </span>
                  ) : !property.icalUrl ? (
                    <span className="text-xs text-gray-500">Add the Airbnb iCal link in Details to sync bookings.</span>
                  ) : property.lastSyncedAt && !syncing ? (
                    <span className="flex items-center gap-1.5 text-xs text-gray-500">
                      <CheckCircle2 size={13} className="shrink-0" /> Last synced {syncedAgo(property.lastSyncedAt)}
                    </span>
                  ) : null}
                </div>

                <CleaningSettings key={`${id}:${property.defaultCleanerId}`} property={property} cleaners={cleaners} onSave={save} defaultOpen />

                <div>
                  <h4 className="text-sm font-semibold text-gray-900 mb-1">Upcoming cleans</h4>
                  {jobs.length === 0 ? (
                    <Empty>{property.icalUrl ? "No cleans coming up." : "Link the Airbnb calendar to schedule cleans."}</Empty>
                  ) : (
                    <ul className="divide-y divide-gray-100">
                      {jobs.map((j) => {
                        const who = cleaners.find((c) => c.id === j.cleanerId);
                        return (
                          <li key={j.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                            <span className="text-gray-900">
                              {formatDate(j.date)}
                              {j.time && <span className="text-gray-500"> · {formatTime(j.time)}</span>}
                              {j.sameDay && (
                                <span className="ml-2 text-[10px] font-display font-bold uppercase tracking-wide bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded">
                                  Same day
                                </span>
                              )}
                            </span>
                            <span className="text-xs text-gray-500 truncate">{who ? who.name : "No cleaner"}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </Loaded>
        </Card>

        <Card title="Guest replies" icon={MessageSquareText} id="guest-replies" onOpen={() => onOpenTool("guests")} openLabel="AI Guest Replies">
          {!snapshot ? (
            <Spinner />
          ) : (
            <div className="space-y-3">
              <ul className="space-y-2 text-sm">
                <li className="flex items-center gap-2">
                  <StatusDot ok={connected} />
                  <span className="text-gray-700">
                    {connected ? "Connected to Airbnb messages (Hospitable)" : "Not connected to Airbnb messages yet"}
                  </span>
                </li>
                {connected && snapshot.testMode && (
                  <li className="flex items-center gap-2">
                    <StatusDot ok={false} />
                    <span className="text-gray-700">Test mode: replies are recorded, not sent to guests</span>
                  </li>
                )}
                {connected && ai && (
                  <li className="flex items-center gap-2">
                    <StatusDot ok={ai.autoReply} />
                    <span className="text-gray-700">
                      {!ai.autoReply ? "AI replies are off" : ai.approveFirst || snapshot.testMode ? "AI drafts each reply for you" : "AI replies automatically"}
                    </span>
                  </li>
                )}
              </ul>
              {needsYou.length === 0 && unanswered.length === 0 ? (
                <Empty>{connected ? "Nothing needs you. The AI has it handled." : "Guest messages show here once the property is connected."}</Empty>
              ) : (
                <ul className="divide-y divide-gray-100 border-t border-gray-100">
                  {needsYou.slice(0, 5).map((c) => (
                    <li key={c.id} className="py-2.5 text-sm">
                      <p className="flex items-center gap-2 text-gray-900">
                        <span className="font-semibold">{c.guestName}</span>
                        <span className="text-[10px] font-display font-bold uppercase tracking-wide bg-red-50 text-red-800 px-1.5 py-0.5 rounded">
                          {FLAG_LABELS[c.flag!.reason]}
                        </span>
                        {c.unread > 0 && <span className="text-xs text-gray-500">{c.unread} unread</span>}
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">{c.flag!.summary}</p>
                    </li>
                  ))}
                  {unanswered.length > 0 && (
                    <li className="py-2.5 text-sm text-gray-700">
                      {unanswered.length} guest {unanswered.length === 1 ? "question" : "questions"} the AI couldn&apos;t answer
                      from the house info.
                    </li>
                  )}
                </ul>
              )}
              <GuestConnection
                propertyId={id}
                status={snapshot.connections[id] ?? "not_connected"}
                onOpenGuests={() => onOpenTool("guests")}
              />
            </div>
          )}
        </Card>

        <Card title="Income estimate" icon={Wallet} id="income">
          <NightlyRate propertyId={id} />
        </Card>

        <Card title="House info" icon={BookOpen} id="house-info" onOpen={() => onOpenTool("guests")} openLabel="Edit house info">
          <Loaded state={houseInfo}>
            {({ filled, total }) => (
              <div>
                <div className="h-2 rounded-full bg-gray-900/10 overflow-hidden">
                  <div className="h-full bg-gray-900 rounded-full" style={{ width: `${Math.round((filled / total) * 100)}%` }} />
                </div>
                <p className="text-sm text-gray-700 mt-2">
                  {filled} of {total} sections filled.{" "}
                  {filled < total && "The AI passes questions it can't answer from these back to you."}
                </p>
                {filled < total && (
                  <div className="mt-3">
                    <LinkButton onClick={() => onOpenTool("guests")}>Fill in house info</LinkButton>
                  </div>
                )}
              </div>
            )}
          </Loaded>
        </Card>

        <Card title="Photos" icon={ImageIcon} id="photos" onOpen={() => onOpenTool("images")} openLabel="Image Refinery">
          <Loaded state={photos}>
            {(p) =>
              p.total === 0 ? (
                <Empty>No saved photos yet. The first photo in the Image Refinery becomes the cover.</Empty>
              ) : (
                <>
                  <ul className="grid grid-cols-3 gap-2">
                    {p.thumbs.map((t) => (
                      <li key={t.id} className="relative aspect-square rounded-lg overflow-hidden bg-gray-100">
                        {/* eslint-disable-next-line @next/next/no-img-element -- signed storage link */}
                        <img src={t.url} alt={t.name} className="absolute inset-0 w-full h-full object-cover" />
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-gray-500 mt-2">
                    {p.total} saved {p.total === 1 ? "photo" : "photos"}. The cover is the first one; move another to the
                    front in the Image Refinery to change it.
                  </p>
                </>
              )
            }
          </Loaded>
        </Card>

        <Card title="Walkthrough videos" icon={Route} onOpen={() => onOpenTool("walkthrough")} openLabel="Walkthrough Builder">
          <Loaded state={videos}>
            {(v) =>
              !v.latest ? (
                <Empty>No walkthrough videos yet.</Empty>
              ) : (
                <>
                  {v.latest.src ? (
                    <FittedVideo src={v.latest.src} controls playsInline preload="metadata" maxHeight="60vh" className="rounded-xl" />
                  ) : (
                    <Empty>The latest video is still being saved. Open the Walkthrough Builder to see it.</Empty>
                  )}
                  <p className="text-xs text-gray-500 mt-2">
                    {v.total} {v.total === 1 ? "video" : "videos"} · latest {formatDateTime(v.latest.createdAt)}
                  </p>
                </>
              )
            }
          </Loaded>
        </Card>

        <Card title="Latest optimised listing" icon={Sparkles} onOpen={() => onOpenTool("listing")} openLabel="Listing Optimiser">
          <Loaded state={listing}>
            {(v) =>
              !v ? (
                <Empty>No optimised listing yet.</Empty>
              ) : (
                <div className="text-sm">
                  <p className="font-semibold text-gray-900 break-words">{versionTitle(v) || "Untitled"}</p>
                  {v.results.summary?.text && <p className="text-gray-600 mt-1 line-clamp-3">{v.results.summary.text}</p>}
                  <p className="text-xs text-gray-500 mt-2">
                    {formatDateTime(v.createdAt)}
                    {typeof v.results.review?.newScore === "number" &&
                      ` · Score ${v.results.review.oldScore} → ${v.results.review.newScore}`}
                  </p>
                </div>
              )
            }
          </Loaded>
        </Card>

        {EVENTS_LIVE && (
          <Card title="Busy dates nearby" icon={Flame} onOpen={() => onOpenTool("events")} openLabel="Event Finder">
            <Loaded state={events}>
              {(days) =>
                !days ? (
                  <Empty>Add the property&apos;s address to see events near it.</Empty>
                ) : days.length === 0 ? (
                  <Empty>No big events within 25 km in the next 60 days.</Empty>
                ) : (
                  <ul className="divide-y divide-gray-100">
                    {days.map((d) => (
                      <li key={d.date} className="py-2.5 text-sm">
                        <p className="font-semibold text-gray-900">{formatDate(d.date)}</p>
                        <p className="text-xs text-gray-500 mt-0.5 truncate">
                          {d.events.slice(0, 3).map((e) => e.name).join(" · ")}
                          {d.events.length > 3 && ` + ${d.events.length - 3} more`}
                        </p>
                      </li>
                    ))}
                  </ul>
                )
              }
            </Loaded>
          </Card>
        )}
      </div>

      <DangerZone property={property} onDeleted={onDeleted} />
    </div>
  );
}

// Disconnect (AI replies stop now; we're told to leave the co-host role) or,
// once disconnected or never connected, the co-host steps to connect.
function GuestConnection({
  propertyId,
  status,
  onOpenGuests,
}: {
  propertyId: string;
  status: "connected" | "not_connected" | "disconnected";
  onOpenGuests: () => void;
}) {
  const { refresh } = useGuestReplies();
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSteps, setShowSteps] = useState(false);

  const disconnect = async () => {
    setWorking(true);
    setError(null);
    try {
      const res = await fetch("/api/guest-replies/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ propertyId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || "Couldn't disconnect. Please try again.");
      setConfirming(false);
      await refresh().catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't disconnect. Please try again.");
    } finally {
      setWorking(false);
    }
  };

  if (status === "connected") {
    return (
      <div className="border-t border-gray-100 pt-3">
        {confirming ? (
          <div className="space-y-2">
            <p className="text-sm text-gray-700">
              The AI stops replying to guests for this property straight away, and we&apos;ll remove our co-host access on
              Airbnb. You can reconnect any time.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={disconnect}
                disabled={working}
                className={`${smallButton} min-h-10 px-4 bg-red-600 text-white hover:bg-red-700`}
              >
                {working && <Loader2 size={13} className="animate-spin" />} Yes, disconnect
              </button>
              <button type="button" onClick={() => setConfirming(false)} className={`${smallButton} min-h-10 px-4 text-gray-700 hover:bg-gray-100`}>
                Keep it connected
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className={`${smallButton} min-h-10 px-3 -ml-3 text-red-700 hover:bg-red-50`}>
            <Unplug size={13} /> Disconnect guest replies
          </button>
        )}
        {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      </div>
    );
  }

  return (
    <div className="border-t border-gray-100 pt-3 space-y-3">
      {status === "disconnected" && (
        <p className="text-sm text-gray-700">
          Disconnected: the AI isn&apos;t replying to guests here. We&apos;re removing our co-host access on Airbnb.
        </p>
      )}
      {showSteps ? (
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
          <CoHostSteps />
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <LinkButton onClick={() => setShowSteps(true)}>{status === "disconnected" ? "Reconnect" : "How to connect"}</LinkButton>
          <button type="button" onClick={onOpenGuests} className="text-xs font-semibold text-gray-600 hover:text-gray-900 hover:underline min-h-9">
            AI Guest Replies →
          </button>
        </div>
      )}
    </div>
  );
}

function DangerZone({ property, onDeleted }: { property: SchedulerProperty; onDeleted: () => void }) {
  const { refresh } = usePropertySelection();
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState<"idle" | "deleting">("idle");
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setStatus("deleting");
    setError(null);
    try {
      await cleaningRepository.deleteProperty(property.id);
      await refresh().catch(() => {});
      onDeleted();
    } catch (err) {
      setStatus("idle");
      setError(err instanceof Error ? err.message : "Couldn't delete the property.");
    }
  };

  return (
    <section id="danger-zone" aria-labelledby="danger-zone-title" className="rounded-2xl border border-red-200 bg-white p-6">
      <h3 id="danger-zone-title" className={`${sectionHeading} flex items-center gap-2 text-red-800`}>
        <AlertTriangle size={18} className="shrink-0" /> Danger zone
      </h3>
      <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-3">
        <p className="flex-1 text-sm text-gray-700">
          Delete {property.name} from every tool, with its cleans and synced bookings. This can&apos;t be undone. Your plan
          stays the same; change how many properties you pay for in Billing.
        </p>
        {confirming ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={remove}
              disabled={status === "deleting"}
              className={`${smallButton} min-h-10 px-4 bg-red-600 text-white hover:bg-red-700`}
            >
              {status === "deleting" && <Loader2 size={13} className="animate-spin" />} Yes, delete it
            </button>
            <button type="button" onClick={() => setConfirming(false)} className={`${smallButton} min-h-10 px-4 text-gray-700 hover:bg-gray-100`}>
              Keep it
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className={`${smallButton} min-h-10 px-4 shrink-0 self-start sm:self-auto border border-red-300 text-red-700 hover:bg-red-50`}
          >
            <Trash2 size={13} /> Delete property
          </button>
        )}
      </div>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </section>
  );
}

function LinkButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`${smallButton} bg-gray-900/8 border border-gray-900/15 text-gray-900 hover:bg-gray-900/15`}>
      {children}
    </button>
  );
}

function Card({
  title,
  icon: Icon,
  id,
  onOpen,
  openLabel,
  children,
}: {
  title: string;
  icon: LucideIcon;
  id?: string;
  onOpen?: () => void;
  openLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="rounded-2xl border border-gray-200 bg-white p-6 min-w-0">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className={`${sectionHeading} flex items-center gap-2`}>
          <Icon size={18} className="shrink-0" /> {title}
        </h3>
        {onOpen && openLabel && (
          <button
            type="button"
            onClick={onOpen}
            aria-label={`Open ${openLabel}`}
            className="shrink-0 -my-2 min-h-11 px-2 text-xs font-display font-semibold text-gray-600 hover:text-gray-900 hover:underline"
          >
            {/* Phones: just "Open", so the title keeps one line. */}
            <span className="sm:hidden">Open</span>
            <span className="hidden sm:inline">{openLabel}</span> →
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

function Loaded<T>({ state, children }: { state: Load<T>; children: (data: T) => React.ReactNode }) {
  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") {
    return (
      <p className="flex items-start gap-2 text-sm text-red-700">
        <AlertCircle size={16} className="shrink-0 mt-0.5" /> {state.error}
      </p>
    );
  }
  return <>{children(state.data)}</>;
}

const Spinner = () => (
  <p className="flex items-center gap-2 text-sm text-gray-500">
    <Loader2 size={16} className="animate-spin" /> Loading…
  </p>
);

const Empty = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-gray-500">{children}</p>;
