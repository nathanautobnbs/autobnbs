"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  CircleDashed,
  Flame,
  House,
  Image as ImageIcon,
  Loader2,
  MapPin,
  MessageSquareText,
  PartyPopper,
  RefreshCw,
  Route,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { cleaningRepository } from "@/lib/cleaning/repository";
import { syncPropertyCalendar } from "@/lib/cleaning/properties";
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
import { sectionHeading, smallButton } from "../cleaning/ui";
import { FittedVideo } from "../FittedVideo";

// /dashboard/properties/<id>: one property at a glance, with links into
// each tool (already switched to this property).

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

type Cleans = { jobs: CleaningJob[]; cleaners: Record<string, Cleaner> };
type Photos = { cover: string | null; thumbs: { id: string; url: string; name: string }[]; total: number };
type Videos = { latest: (SavedVideo & { src: string | null }) | null; total: number };

export default function PropertyProfile({
  property,
  onOpenTool,
}: {
  property: SchedulerProperty;
  onOpenTool: (tool: Tool) => void;
}) {
  const id = property.id;
  const { refresh: refreshProperties } = usePropertySelection();
  const { snapshot } = useGuestReplies();
  const [sync, setSync] = useState<{ status: "idle" | "syncing" | "error"; error?: string }>({ status: "idle" });
  const [cleansKey, setCleansKey] = useState(0);

  const cleans = useLoad<Cleans>(async () => {
    const data = await cleaningRepository.load();
    const today = todayISO();
    const jobs = data.jobs
      .filter((j) => j.propertyId === id && j.status === "scheduled" && j.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, UPCOMING_CLEANS);
    return { jobs, cleaners: Object.fromEntries(data.cleaners.map((c) => [c.id, c])) };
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

  const runSync = async () => {
    setSync({ status: "syncing" });
    try {
      await syncPropertyCalendar(property);
      setSync({ status: "idle" });
      setCleansKey((k) => k + 1);
      await refreshProperties();
    } catch (err) {
      setSync({ status: "error", error: err instanceof Error ? err.message : "Sync failed." });
    }
  };

  const connected = snapshot?.connections[id] === "connected";
  const needsYou = (snapshot?.conversations ?? []).filter((c) => c.propertyId === id && c.flag);
  const unanswered = (snapshot?.unanswered ?? []).filter((q) => q.propertyId === id);

  return (
    <div className="space-y-6">
      {/* Overview */}
      <section className="glass-card rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
        <div className="relative aspect-[4/3] md:aspect-auto md:min-h-[240px] bg-gray-100">
          {photos.status === "done" && photos.data.cover ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed storage link
            <img src={photos.data.cover} alt={`${property.name} cover photo`} className="absolute inset-0 w-full h-full object-cover" />
          ) : (
            <button
              type="button"
              onClick={() => onOpenTool("images")}
              className="absolute inset-0 w-full h-full flex flex-col items-center justify-center gap-2 text-sm text-gray-500 hover:bg-gray-200/60"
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
            <p className="flex items-start gap-1.5 text-sm text-gray-700">
              <MapPin size={15} className="shrink-0 mt-0.5" />
              <span className="break-words">{property.address || "No address yet"}</span>
            </p>
            {(property.propertyType || areaOf(property)) && (
              <p className="flex items-center gap-1.5 text-sm text-gray-500 mt-1">
                <House size={15} className="shrink-0" />
                {[property.propertyType, areaOf(property)].filter(Boolean).join(" in ")}
              </p>
            )}
            {photos.status === "done" && photos.data.total > 0 && (
              <p className="text-xs text-gray-500 mt-2">
                The cover is the first photo in the{" "}
                <button type="button" onClick={() => onOpenTool("images")} className="underline hover:text-gray-900">
                  Image Refinery
                </button>
                . Move another to the front there to change it.
              </p>
            )}
          </div>

          <ul className="space-y-2 text-sm">
            <StatusRow
              ok={!!property.icalUrl && !!property.lastSyncedAt}
              label={
                !property.icalUrl
                  ? "No Airbnb calendar linked"
                  : property.lastSyncedAt
                    ? `Airbnb calendar synced ${formatDateTime(property.lastSyncedAt)}`
                    : "Airbnb calendar not synced yet"
              }
              action={
                property.icalUrl ? (
                  <button
                    type="button"
                    onClick={runSync}
                    disabled={sync.status === "syncing"}
                    className={`${smallButton} bg-gray-900 text-white hover:bg-gray-800`}
                  >
                    {sync.status === "syncing" ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                    {sync.status === "syncing" ? "Syncing…" : "Sync now"}
                  </button>
                ) : (
                  <LinkButton onClick={() => onOpenTool("properties")}>Add link</LinkButton>
                )
              }
            />
            {sync.status === "error" && <li className="text-xs text-red-700 pl-6">{sync.error}</li>}
            <StatusRow
              ok={connected}
              label={connected ? "Connected to Airbnb messages (Hospitable)" : "Not connected to Airbnb messages yet"}
              action={!connected && <LinkButton onClick={() => onOpenTool("guests")}>How to connect</LinkButton>}
            />
            <StatusRow
              ok={houseInfo.status === "done" && houseInfo.data.filled === houseInfo.data.total}
              label={
                houseInfo.status === "done"
                  ? `House info ${houseInfo.data.filled} of ${houseInfo.data.total} sections filled`
                  : houseInfo.status === "loading"
                    ? "House info…"
                    : "Couldn't load house info"
              }
              action={
                houseInfo.status === "done" &&
                houseInfo.data.filled < houseInfo.data.total && <LinkButton onClick={() => onOpenTool("guests")}>Fill in</LinkButton>
              }
            />
          </ul>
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
            className="glass-card rounded-2xl min-h-12 px-3 py-3 flex flex-col items-center justify-center gap-1.5 text-xs font-display font-semibold text-gray-900 hover:bg-gold-600"
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <Card title="Upcoming cleans" icon={CalendarCheck} onOpen={() => onOpenTool("cleaning")} openLabel="Cleaning Scheduler">
          <Loaded state={cleans}>
            {({ jobs, cleaners }) =>
              jobs.length === 0 ? (
                <Empty>{property.icalUrl ? "No cleans coming up." : "Link the Airbnb calendar to schedule cleans."}</Empty>
              ) : (
                <ul className="divide-y divide-pink-100">
                  {jobs.map((j) => (
                    <li key={j.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                      <span className="text-gray-900">
                        {formatDate(j.date)}
                        {j.time && <span className="text-gray-500"> · {formatTime(j.time)}</span>}
                        {j.sameDay && (
                          <span className="ml-2 text-[10px] font-display font-bold uppercase tracking-wide bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded">
                            Same day
                          </span>
                        )}
                      </span>
                      <span className="text-xs text-gray-500 truncate">
                        {j.cleanerId && cleaners[j.cleanerId] ? cleaners[j.cleanerId].name : "No cleaner"}
                      </span>
                    </li>
                  ))}
                </ul>
              )
            }
          </Loaded>
        </Card>

        <Card title="Guest messages needing you" icon={MessageSquareText} onOpen={() => onOpenTool("guests")} openLabel="Guest inbox">
          {!snapshot ? (
            <Spinner />
          ) : needsYou.length === 0 && unanswered.length === 0 ? (
            <Empty>{connected ? "Nothing needs you. The AI has it handled." : "Guest messages show here once the property is connected."}</Empty>
          ) : (
            <ul className="divide-y divide-pink-100">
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
                  {unanswered.length} guest {unanswered.length === 1 ? "question" : "questions"} the AI couldn&apos;t answer from
                  the house info.
                </li>
              )}
            </ul>
          )}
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
                  <ul className="divide-y divide-pink-100">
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

        <Card title="Photos" icon={ImageIcon} onOpen={() => onOpenTool("images")} openLabel="Image Refinery">
          <Loaded state={photos}>
            {(p) =>
              p.total === 0 ? (
                <Empty>No saved photos yet.</Empty>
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
                    {p.total} saved {p.total === 1 ? "photo" : "photos"}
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

        <Card title="House info" icon={BookOpen} onOpen={() => onOpenTool("guests")} openLabel="AI Guest Replies">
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
              </div>
            )}
          </Loaded>
        </Card>
      </div>

    </div>
  );
}

function StatusRow({ ok, label, action }: { ok: boolean; label: string; action?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="flex items-center gap-2 flex-1 min-w-[12rem]">
        {ok ? (
          <CheckCircle2 size={16} className="shrink-0 text-green-700" />
        ) : (
          <CircleDashed size={16} className="shrink-0 text-amber-600" />
        )}
        <span className={ok ? "text-gray-900" : "text-gray-700"}>{label}</span>
      </span>
      {action}
    </li>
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
  onOpen,
  openLabel,
  children,
}: {
  title: string;
  icon: LucideIcon;
  onOpen: () => void;
  openLabel: string;
  children: React.ReactNode;
}) {
  return (
    <section className="glass-card rounded-2xl p-6">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className={`${sectionHeading} flex items-center gap-2`}>
          <Icon size={18} className="shrink-0" /> {title}
        </h3>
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
