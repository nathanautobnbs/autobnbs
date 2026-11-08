"use client";

import { useEffect, useRef, useState } from "react";
import { Upload, X, AlertTriangle, Download, Loader2, RotateCcw, Wand2, UserX, Video } from "lucide-react";
import { resetLabel, useUsage } from "@/components/dashboard/usage/UsageBadge";
import { usePropertySelection } from "@/components/dashboard/PropertyContext";
import { ChooseProperty } from "@/components/dashboard/PropertySwitcher";
import type { SchedulerProperty } from "@/lib/cleaning/types";
import { formatDateTime } from "@/lib/cleaning/dates";
import { propertyLabel } from "@/lib/properties/labels";
import { propertyVideos, signedUrl, type SavedVideo } from "@/lib/properties/media";
import { BUSY_MESSAGE, fetchWithBusyRetry, type BusyInfo } from "@/lib/ai/busy";

// Mirrors lib/walkthrough/seedance.ts (not imported, to keep server code out
// of the client bundle).
const MIN_PHOTOS = 2;
const MAX_PHOTOS = 12;

const POLL_INTERVAL_MS = 5000;
// Seedance reports no real progress; this ~6 minute figure comes from real
// runs in the surveyor project and only drives an estimated progress bar.
const ESTIMATED_DURATION_MS = 360000;
const ESTIMATE_CAP_PERCENT = 96;
const MAX_POLL_FAILURES = 6;
// The video being made, per property, so it resumes after a reload.
const storageKey = (propertyId: string) => `autobnbs:walkthrough:task:${propertyId}`;
// Before videos belonged to a property; a video still running there is
// picked up by the first property opened.
const LEGACY_STORAGE_KEY = "autobnbs:walkthrough:task";

const ROOM_LABELS: Record<string, string> = {
  entry: "Entry",
  living_room: "Living room",
  dining_room: "Dining room",
  kitchen: "Kitchen",
  hallway: "Hallway",
  bedroom: "Bedroom",
  bathroom: "Bathroom",
  outdoor: "Outdoor",
  other: "Other",
};

type Phase = "idle" | "checking" | "generating" | "done" | "error";
type RejectReason = "person" | "aspect_ratio" | "file";
type Photo = { file: File; preview: string };
type OrderEntry = { preview: string; roomType: string };

function estimateProgress(elapsedMs: number): number {
  if (elapsedMs <= 0) return 0;
  return Math.min(ESTIMATE_CAP_PERCENT, 100 * (1 - Math.exp(-elapsedMs / ESTIMATED_DURATION_MS)));
}

function readStoredTask(propertyId: string): { id: string; startedAt: number } | null {
  try {
    const raw = localStorage.getItem(storageKey(propertyId)) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStoredTask(propertyId: string, value: { id: string; startedAt: number } | null) {
  try {
    if (value) localStorage.setItem(storageKey(propertyId), JSON.stringify(value));
    else localStorage.removeItem(storageKey(propertyId));
  } catch {
    // Storage unavailable — resuming after a refresh just won't work.
  }
}

// Videos are saved per property, so with "All properties" selected the
// tool asks which one first.
export default function WalkthroughBuilder({ onAddProperty }: { onAddProperty?: () => void }) {
  const { selected } = usePropertySelection();
  if (!selected) return <ChooseProperty tool="Walkthrough Builder" onAddProperty={onAddProperty} />;
  return <PropertyWalkthroughBuilder key={selected.id} property={selected} />;
}

function PropertyWalkthroughBuilder({ property }: { property: SchedulerProperty }) {
  const propertyId = property.id;
  // Bumped when a video finishes, to reload the saved list.
  const [savedVersion, setSavedVersion] = useState(0);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  // The photo check is waiting to retry because the AI service is busy.
  const [checkBusy, setCheckBusy] = useState<BusyInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejected, setRejected] = useState<Map<number, RejectReason>>(new Map());
  const [order, setOrder] = useState<OrderEntry[]>([]);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pollFailures = useRef(0);
  // Counted and enforced by the server; this is just for showing what's left.
  const { usage, refresh: refreshUsage, limitReached: capReached } = useUsage("walkthrough");

  // Resume a generation that was still running when the page was left.
  useEffect(() => {
    const stored = readStoredTask(propertyId);
    if (stored) {
      setTaskId(stored.id);
      setStartedAt(stored.startedAt);
      setPhase("generating");
    }
  }, [propertyId]);

  // Tick the estimated progress bar while busy.
  useEffect(() => {
    if (phase !== "checking" && phase !== "generating") return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [phase]);

  // Poll BytePlus (via our API) until the task finishes.
  useEffect(() => {
    if (phase !== "generating" || !taskId) return;
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/api/walkthrough/${taskId}`, { cache: "no-store" });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          if (res.status === 400 || res.status === 500 || ++pollFailures.current >= MAX_POLL_FAILURES) {
            throw new Error(data.error || "Could not check status.");
          }
          return;
        }
        pollFailures.current = 0;
        if (data.status === "succeeded" && data.hasVideo) {
          writeStoredTask(propertyId, null);
          setPhase("done");
          setSavedVersion((v) => v + 1);
        } else if (data.status === "failed" || data.status === "expired" || data.status === "cancelled") {
          writeStoredTask(propertyId, null);
          // The server gives a failed video's count back.
          setError(
            `${data.error || "The walkthrough failed to generate."}${data.refunded ? " It doesn't count towards this month's videos." : ""}`
          );
          setPhase("error");
          refreshUsage();
        }
      } catch (err) {
        if (cancelled) return;
        writeStoredTask(propertyId, null);
        setError(err instanceof Error ? err.message : "Something went wrong.");
        setPhase("error");
      }
    }

    poll();
    const t = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [phase, taskId, refreshUsage, propertyId]);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const incoming = Array.from(list).filter((f) => f.type.startsWith("image/"));
    setPhotos((prev) => {
      const room = MAX_PHOTOS - prev.length;
      const added = incoming.slice(0, room).map((file) => ({ file, preview: URL.createObjectURL(file) }));
      return [...prev, ...added];
    });
    setRejected(new Map());
    setError(null);
    if (phase === "error") setPhase("idle");
  }

  function removePhoto(index: number) {
    setPhotos((prev) => {
      URL.revokeObjectURL(prev[index].preview);
      return prev.filter((_, i) => i !== index);
    });
    setRejected(new Map());
    setError(null);
    if (phase === "error") setPhase("idle");
  }

  async function handleGenerate() {
    if (photos.length < MIN_PHOTOS || isBusy || capReached) return;
    setPhase("checking");
    setError(null);
    setRejected(new Map());
    setOrder([]);
    setTaskId(null);
    const start = Date.now();
    setStartedAt(start);
    setNow(start);
    pollFailures.current = 0;

    try {
      // A FormData body is sent once, so each retry builds a new one.
      const res = await fetchWithBusyRetry(() => {
        const body = new FormData();
        photos.forEach((p) => body.append("photos", p.file));
        body.append("propertyId", propertyId);
        return fetch("/api/walkthrough/generate", { method: "POST", body });
      }, setCheckBusy);
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (Array.isArray(data.rejectedIndexes) && data.rejectedReason) {
          setRejected(new Map(data.rejectedIndexes.map((i: number) => [i, data.rejectedReason as RejectReason])));
        }
        if (data.code === "usage_limit") refreshUsage();
        if (data.code === "ai_busy") throw new Error("The photo check is still busy. Please try again in a minute.");
        throw new Error(data.error || "Could not start generation.");
      }

      setOrder(
        (data.order as { index: number; roomType: string }[]).map((o) => ({
          preview: photos[o.index].preview,
          roomType: o.roomType,
        }))
      );
      // The server counted it once the video started; show the new total.
      refreshUsage();
      writeStoredTask(propertyId, { id: data.id, startedAt: start });
      setTaskId(data.id);
      setPhase("generating");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setPhase("error");
    }
  }

  function startOver() {
    photos.forEach((p) => URL.revokeObjectURL(p.preview));
    writeStoredTask(propertyId, null);
    setPhotos([]);
    setOrder([]);
    setTaskId(null);
    setStartedAt(null);
    setRejected(new Map());
    setError(null);
    setPhase("idle");
  }

  const isBusy = phase === "checking" || phase === "generating";
  const canEditPhotos = phase === "idle" || phase === "error";
  const percent = startedAt ? Math.round(estimateProgress(now - startedAt)) : 0;
  const hasPersonFlag = Array.from(rejected.values()).includes("person");

  return (
    <div className="space-y-5">
      {/* People warning — always shown up front */}
      <div className="rounded-2xl bg-gold-600 border border-pink-200 px-6 py-4 flex items-start gap-3">
        <UserX size={20} className="text-gray-900 shrink-0 mt-0.5" />
        <div className="text-sm text-gray-900 leading-relaxed">
          <p className="font-display font-semibold">Don&apos;t include photos with people in them.</p>
          <p className="text-gray-700 mt-0.5">
            Every photo is checked before generating. Any photo with a person in it will be flagged and
            you&apos;ll need to remove it. Use clear, well-lit photos at normal resolution; a blurry photo gives
            you a blurry video.
          </p>
        </div>
      </div>

      {phase === "done" && taskId ? (
        <div className="glass-card rounded-2xl p-6">
          <video
            src={`/api/walkthrough/${taskId}/video`}
            controls
            autoPlay
            playsInline
            className="w-full rounded-xl bg-gray-900 aspect-video"
          />
          <div className="flex flex-wrap items-center justify-between gap-3 mt-5">
            <p className="text-sm text-gray-500">
              Your walkthrough is ready, and saved to {propertyLabel(property)} below.
            </p>
            <div className="flex gap-2">
              <button
                onClick={startOver}
                className="inline-flex items-center gap-2 bg-gray-900/8 border border-gray-900/15 text-gray-900 font-display font-semibold text-sm px-5 py-2.5 rounded-full hover:bg-gray-900/15 transition-all duration-200"
              >
                <RotateCcw size={16} />
                New walkthrough
              </button>
              <a
                href={`/api/walkthrough/${taskId}/video?download=1`}
                download="property-walkthrough.mp4"
                className="inline-flex items-center gap-2 bg-gray-900 text-white font-display font-semibold text-sm px-5 py-2.5 rounded-full shadow-md hover:bg-gray-800 hover:scale-105 transition-all duration-200"
              >
                <Download size={16} />
                Download
              </a>
            </div>
          </div>
        </div>
      ) : (
        <div className="glass-card rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display font-bold text-lg text-gray-900">Photos of {propertyLabel(property)}</h3>
            <span className="text-xs text-gray-500">
              {photos.length}/{MAX_PHOTOS} · at least {MIN_PHOTOS}
            </span>
          </div>

          {canEditPhotos && photos.length < MAX_PHOTOS && (
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") fileInputRef.current?.click();
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                addFiles(e.dataTransfer.files);
              }}
              className={`rounded-2xl border-2 border-dashed px-6 py-10 text-center cursor-pointer transition-colors ${
                dragOver ? "border-gray-900 bg-gold-600" : "border-pink-200 hover:bg-navy-800"
              }`}
            >
              <Upload size={26} className="mx-auto text-gray-900 mb-3" />
              <p className="font-display font-semibold text-gray-900 text-sm">Drop photos here or click to upload</p>
              <p className="text-gray-500 text-xs mt-1">JPG, PNG or WebP · up to 15 MB each · any order</p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>
          )}

          {photos.length > 0 && order.length === 0 && (
            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3 mt-4">
              {photos.map((p, i) => {
                const reason = rejected.get(i);
                return (
                  <div
                    key={p.preview}
                    className={`relative aspect-square rounded-xl overflow-hidden bg-navy-700 ${
                      reason ? "ring-2 ring-red-500" : ""
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.preview} alt={p.file.name} className="w-full h-full object-cover" />
                    {reason && (
                      <span className="absolute bottom-0 inset-x-0 bg-red-600 text-white text-[10px] font-semibold px-1.5 py-1 text-center">
                        {reason === "person" ? "Person detected" : reason === "aspect_ratio" ? "Bad crop" : "Can't read"}
                      </span>
                    )}
                    {canEditPhotos && (
                      <button
                        onClick={() => removePhoto(i)}
                        aria-label={`Remove ${p.file.name}`}
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-white/90 text-gray-900 flex items-center justify-center hover:bg-white"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {order.length > 0 && (
            <div className="mt-1">
              <p className="text-xs font-display font-semibold text-gray-500 uppercase tracking-widest mb-3">
                Room order detected by AI
              </p>
              <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                {order.map((o, i) => (
                  <div key={o.preview} className="relative aspect-square rounded-xl overflow-hidden bg-navy-700">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={o.preview} alt={ROOM_LABELS[o.roomType] ?? o.roomType} className="w-full h-full object-cover" />
                    <span className="absolute top-1.5 left-1.5 w-5 h-5 rounded-full bg-gray-900 text-white text-[10px] font-bold flex items-center justify-center">
                      {i + 1}
                    </span>
                    <span className="absolute bottom-0 inset-x-0 bg-white/90 text-gray-900 text-[10px] font-semibold px-1.5 py-1 text-center">
                      {ROOM_LABELS[o.roomType] ?? o.roomType}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="mt-5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 flex items-start gap-2.5 text-sm text-red-800">
              <AlertTriangle size={18} className="shrink-0 mt-0.5" />
              <div>
                <p>{error}</p>
                {hasPersonFlag && (
                  <p className="text-red-700 mt-1">Remove the photos marked &quot;Person detected&quot;, then try again.</p>
                )}
              </div>
            </div>
          )}

          {isBusy ? (
            <div className="mt-6">
              <div className="flex items-center justify-between text-sm mb-2">
                <span className="flex items-center gap-2 text-gray-700 font-medium">
                  <Loader2 size={16} className="animate-spin" />
                  {phase === "checking"
                    ? checkBusy
                      ? BUSY_MESSAGE
                      : "Checking photos for people and ordering rooms…"
                    : "Generating your walkthrough video…"}
                </span>
                {phase === "generating" && <span className="text-gray-500 tabular-nums">~{percent}%</span>}
              </div>
              <div className="h-2 rounded-full bg-navy-700 overflow-hidden">
                <div
                  className="h-full bg-gray-900 rounded-full transition-all duration-500"
                  style={{ width: `${phase === "checking" ? 4 : Math.max(4, percent)}%` }}
                />
              </div>
              <p className="text-xs text-gray-500 mt-2">
                {phase === "checking"
                  ? checkBusy
                    ? `The AI service is busy. Trying again in ${checkBusy.retryInSeconds}s, nothing's lost.`
                    : "This takes a few seconds."
                  : "Usually takes 5 to 8 minutes. The percentage is an estimate. You can leave this page and come back."}
              </p>
            </div>
          ) : (
            <>
            {usage && (
              <div
                className={`mt-6 rounded-xl px-4 py-3 flex items-start gap-2.5 text-sm ${
                  capReached ? "bg-red-50 border border-red-200 text-red-800" : "bg-navy-800 border border-pink-100 text-gray-700"
                }`}
              >
                <Video size={18} className="shrink-0 mt-0.5" />
                <p>
                  {capReached ? (
                    <>
                      You&apos;ve used all {usage.limit} walkthrough videos for this month. Your allowance resets on{" "}
                      {resetLabel()}.
                    </>
                  ) : (
                    <>
                      <span className="font-semibold">
                        {usage.remaining} of {usage.limit}
                      </span>{" "}
                      videos left this month. Shared across all your properties.
                    </>
                  )}
                </p>
              </div>
            )}
            <div className={`${usage ? "mt-4" : "mt-6"} flex flex-wrap items-center justify-between gap-3`}>
              <p className="text-xs text-gray-500">
                {photos.length >= MIN_PHOTOS
                  ? `Rooms are ordered automatically. The video will be about ${Math.min(30, Math.max(8, Math.round(photos.length * 2.2)))} seconds long.`
                  : `Add at least ${MIN_PHOTOS} photos to get started.`}
              </p>
              <button
                onClick={handleGenerate}
                disabled={photos.length < MIN_PHOTOS || rejected.size > 0 || capReached}
                className="inline-flex items-center gap-2 bg-gray-900 text-white font-display font-semibold text-sm px-5 py-2.5 rounded-full shadow-md hover:bg-gray-800 hover:scale-105 transition-all duration-200 disabled:opacity-40 disabled:hover:scale-100 disabled:cursor-not-allowed"
              >
                <Wand2 size={16} />
                Generate walkthrough
              </button>
            </div>
            </>
          )}
        </div>
      )}

      <SavedVideos propertyId={propertyId} reload={savedVersion} />
    </div>
  );
}

// ---------- Saved videos ----------

type ShownVideo = SavedVideo & { src: string | null; download: string | null };

const RECENT_MS = 23 * 60 * 60 * 1000;

// The property's finished videos, newest first. A video that finished but
// isn't in storage yet (the copy failed, or it was made before videos were
// kept) plays from BytePlus while its link lasts, and is saved on the way.
function SavedVideos({ propertyId, reload }: { propertyId: string; reload: number }) {
  const [videos, setVideos] = useState<ShownVideo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = (await propertyVideos.list(propertyId)).filter((v) => v.status === "succeeded");
        const shown = await Promise.all(
          list.map(async (v): Promise<ShownVideo> => {
            if (v.videoPath) {
              const [src, download] = await Promise.all([
                signedUrl(v.videoPath).catch(() => null),
                signedUrl(v.videoPath, "property-walkthrough.mp4").catch(() => null),
              ]);
              return { ...v, src, download };
            }
            if (Date.now() - new Date(v.createdAt).getTime() < RECENT_MS) {
              // Asks the server to check it, which saves it.
              fetch(`/api/walkthrough/${v.taskId}`, { cache: "no-store" }).catch(() => {});
              return { ...v, src: `/api/walkthrough/${v.taskId}/video`, download: `/api/walkthrough/${v.taskId}/video?download=1` };
            }
            return { ...v, src: null, download: null };
          })
        );
        if (!cancelled) setVideos(shown);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Couldn't load your walkthrough videos.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [propertyId, reload]);

  if (error) return <p className="text-sm text-red-700">{error}</p>;
  if (!videos || videos.length === 0) return null;

  return (
    <section className="glass-card rounded-2xl p-6">
      <h3 className="font-display font-bold text-lg text-gray-900">Saved walkthroughs</h3>
      <p className="text-xs text-gray-500 mt-0.5">Every walkthrough made for this property, newest first.</p>
      <ul className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-5">
        {videos.map((v) => (
          <li key={v.taskId} className="rounded-xl border border-pink-200 bg-white overflow-hidden">
            {v.src ? (
              <video src={v.src} controls playsInline preload="metadata" className="w-full bg-gray-900 aspect-video" />
            ) : (
              <div className="aspect-video bg-gray-100 flex items-center justify-center text-center px-6 text-xs text-gray-500">
                Made before videos were kept. BytePlus&apos;s copy has expired.
              </div>
            )}
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-xs text-gray-500">{formatDateTime(v.createdAt)}</span>
              {v.download && (
                <a
                  href={v.download}
                  download="property-walkthrough.mp4"
                  className="inline-flex items-center gap-1.5 min-h-11 px-3 text-xs font-display font-semibold text-gray-900 hover:underline"
                >
                  <Download size={14} /> Download
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
