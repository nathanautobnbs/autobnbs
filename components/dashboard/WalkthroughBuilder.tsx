"use client";

import { useEffect, useRef, useState } from "react";
import {
  Upload,
  X,
  AlertTriangle,
  Download,
  Loader2,
  RotateCcw,
  Wand2,
  UserX,
  Video,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  Trash2,
  RefreshCw,
} from "lucide-react";
import { resetLabel, useUsage } from "@/components/dashboard/usage/UsageBadge";
import { usePropertySelection } from "@/components/dashboard/PropertyContext";
import { ChooseProperty } from "@/components/dashboard/PropertySwitcher";
import type { SchedulerProperty } from "@/lib/cleaning/types";
import { formatDateTime } from "@/lib/cleaning/dates";
import { propertyLabel } from "@/lib/properties/labels";
import { propertyVideos, signedUrl, type SavedVideo } from "@/lib/properties/media";
import { FittedVideo } from "@/components/dashboard/FittedVideo";
import { ACCEPT_ATTR, ACCEPTED_LABEL, MAX_FILE_MB, jpegCopy, prepareFile, rejectReason } from "@/lib/images/browser";
import { BUSY_MESSAGE, fetchWithBusyRetry, type BusyInfo } from "@/lib/ai/busy";

// Mirror lib/walkthrough/seedance.ts (not imported, to keep server code out
// of the client bundle).
const MIN_PHOTOS = 2;
const MAX_PHOTOS = 12;
const CLIP_SECONDS = 4;
// What each join takes off: the dissolve and the sped-up ends
// (lib/walkthrough/ffmpeg.ts joinedSeconds).
const JOIN_SECONDS = 0.54;
const RESOLUTION = "720p HD";
const videoSeconds = (photos: number) => Math.round(photos * CLIP_SECONDS - Math.max(0, photos - 1) * JOIN_SECONDS);

// lib/walkthrough/ffmpeg.ts MUSIC_TRACKS, and none.
type Music = "none" | "calm" | "warm" | "bright";
const MUSIC_CHOICES: { id: Music; label: string; hint: string }[] = [
  { id: "none", label: "No music", hint: "Silent" },
  { id: "calm", label: "Calm", hint: "Soft, slow chords" },
  { id: "warm", label: "Warm", hint: "Low and mellow" },
  { id: "bright", label: "Bright", hint: "Light, with a gentle sparkle" },
];

// Photos are sent as JPEG copies this size, so even 12 fit in one request.
const SEND_LONG_EDGE = 1280;
const SEND_TOTAL_LIMIT = 4 * 1024 * 1024;

const POLL_INTERVAL_MS = 5000;
// Only for the progress bar between finished clips. Clips are made at the
// same time, each in a few minutes.
const ESTIMATED_DURATION_MS = 300000;
const ESTIMATE_CAP_PERCENT = 95;
const MAX_POLL_FAILURES = 12;
const CHECK_LINE = "Check this matches the real property before using it.";
// The video being made, per property, so it resumes after a reload.
const storageKey = (propertyId: string) => `autobnbs:walkthrough:task:${propertyId}`;
// Before videos belonged to a property; a video still running there is
// picked up by the first property opened.
const LEGACY_STORAGE_KEY = "autobnbs:walkthrough:task";

type Phase = "idle" | "checking" | "generating" | "done" | "error";
type RejectReason = "person" | "aspect_ratio" | "file";
type Photo = { blob: Blob; name: string; preview: string };
type Progress = { clipsTotal: number; clipsDone: number; dropped: number[] };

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

const moved = <T,>(list: T[], from: number, to: number): T[] => {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
};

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
  const [preparing, setPreparing] = useState(false);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [music, setMusic] = useState<Music>("none");
  // The photo check is waiting to retry because the AI service is busy.
  const [checkBusy, setCheckBusy] = useState<BusyInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejected, setRejected] = useState<Map<number, RejectReason>>(new Map());
  const [progress, setProgress] = useState<Progress | null>(null);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pollFailures = useRef(0);
  // Counted and enforced by the server; this is just for showing what's left.
  const { usage, refresh: refreshUsage, limitReached: capReached } = useUsage("walkthrough");

  // Resume a video that was still being made when the page was left.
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

  // Check (and move along) the video until it's finished.
  useEffect(() => {
    if (phase !== "generating" || !taskId) return;
    let cancelled = false;
    let inFlight = false;

    async function poll() {
      if (inFlight) return;
      inFlight = true;
      try {
        const res = await fetch(`/api/walkthrough/${taskId}`, { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          if (res.status === 400 || res.status === 404 || ++pollFailures.current >= MAX_POLL_FAILURES) {
            throw new Error(data.error || "We couldn't check on your video.");
          }
          return;
        }
        pollFailures.current = 0;
        setProgress({ clipsTotal: data.clipsTotal ?? 0, clipsDone: data.clipsDone ?? 0, dropped: data.dropped ?? [] });
        if (data.status === "succeeded" && data.hasVideo) {
          writeStoredTask(propertyId, null);
          setPhase("done");
          setSavedVersion((v) => v + 1);
        } else if (data.status === "failed") {
          writeStoredTask(propertyId, null);
          setError(data.error || "Your walkthrough couldn't be made.");
          setPhase("error");
          refreshUsage();
        }
      } catch (err) {
        if (cancelled) return;
        writeStoredTask(propertyId, null);
        setError(err instanceof Error ? err.message : "Something went wrong.");
        setPhase("error");
      } finally {
        inFlight = false;
      }
    }

    poll();
    const t = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [phase, taskId, refreshUsage, propertyId]);

  async function addFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    const incoming = Array.from(list);
    const problems: string[] = [];
    const room = MAX_PHOTOS - photos.length;
    if (incoming.length > room) problems.push(`Only ${MAX_PHOTOS} photos fit in one walkthrough, so ${incoming.length - room} weren't added.`);
    setPreparing(true);
    setRejected(new Map());
    setError(null);
    if (phase === "error") setPhase("idle");
    const added: Photo[] = [];
    for (const file of incoming.slice(0, Math.max(0, room))) {
      const reason = rejectReason(file);
      if (reason) {
        problems.push(`${reason}.`);
        continue;
      }
      try {
        const { blob } = await prepareFile(file);
        const copy = await jpegCopy(blob, SEND_LONG_EDGE, 0.85);
        added.push({ blob: copy, name: file.name, preview: URL.createObjectURL(copy) });
      } catch (err) {
        problems.push(err instanceof Error ? err.message : `${file.name} couldn't be read.`);
      }
    }
    setPhotos((prev) => [...prev, ...added].slice(0, MAX_PHOTOS));
    setFileErrors(problems);
    setPreparing(false);
  }

  function removePhoto(index: number) {
    setPhotos((prev) => {
      URL.revokeObjectURL(prev[index].preview);
      return prev.filter((_, i) => i !== index);
    });
    setRejected(new Map());
    setFileErrors([]);
    setError(null);
    if (phase === "error") setPhase("idle");
  }

  function movePhoto(from: number, to: number) {
    if (to < 0 || to >= photos.length || from === to) return;
    setPhotos((prev) => moved(prev, from, to));
    setRejected(new Map());
  }

  async function handleGenerate() {
    if (photos.length < MIN_PHOTOS || isBusy || capReached) return;
    setPhase("checking");
    setError(null);
    setRejected(new Map());
    setProgress(null);
    setTaskId(null);
    const start = Date.now();
    setStartedAt(start);
    setNow(start);
    pollFailures.current = 0;

    try {
      // Very detailed photos can add up to more than one request carries.
      let blobs = photos.map((p) => p.blob);
      if (blobs.reduce((n, b) => n + b.size, 0) > SEND_TOTAL_LIMIT) {
        blobs = await Promise.all(blobs.map((b) => jpegCopy(b, 960, 0.8)));
      }
      // A FormData body is sent once, so each retry builds a new one.
      const res = await fetchWithBusyRetry(() => {
        const body = new FormData();
        blobs.forEach((b, i) => body.append("photos", b, `photo-${i + 1}.jpg`));
        body.append("propertyId", propertyId);
        body.append("music", music);
        return fetch("/api/walkthrough/generate", { method: "POST", body });
      }, setCheckBusy);
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (Array.isArray(data.rejectedIndexes) && data.rejectedReason) {
          setRejected(new Map(data.rejectedIndexes.map((i: number) => [i, data.rejectedReason as RejectReason])));
        }
        if (data.code === "usage_limit") refreshUsage();
        if (data.code === "ai_busy") throw new Error("The photo check is still busy. Please try again in a minute.");
        if (res.status === 413) throw new Error("These photos are too large to send together. Try fewer photos.");
        throw new Error(data.error || "Your walkthrough couldn't be started. Please try again.");
      }

      // The server counted it once the video started; show the new total.
      refreshUsage();
      writeStoredTask(propertyId, { id: data.id, startedAt: start });
      setProgress({ clipsTotal: data.clips ?? photos.length, clipsDone: 0, dropped: [] });
      setTaskId(data.id);
      setPhase("generating");
    } catch (err) {
      setError(
        err instanceof TypeError
          ? "We couldn't reach AutoBNBs. Check your internet connection and try again."
          : err instanceof Error
            ? err.message
            : "Something went wrong."
      );
      setPhase("error");
    }
  }

  function startOver() {
    photos.forEach((p) => URL.revokeObjectURL(p.preview));
    writeStoredTask(propertyId, null);
    setPhotos([]);
    setProgress(null);
    setTaskId(null);
    setStartedAt(null);
    setRejected(new Map());
    setFileErrors([]);
    setError(null);
    setPhase("idle");
  }

  const isBusy = phase === "checking" || phase === "generating";
  const canEditPhotos = phase === "idle" || phase === "error";
  const clipShare = progress && progress.clipsTotal > 0 ? (100 * progress.clipsDone) / progress.clipsTotal : 0;
  const percent = startedAt ? Math.round(Math.max(clipShare * 0.95, estimateProgress(now - startedAt))) : 0;
  const hasPersonFlag = Array.from(rejected.values()).includes("person");
  const left = usage?.remaining ?? null;
  const costNote =
    left === null ? "Uses 1 of this month's videos." : `Uses 1 of your ${left} video${left === 1 ? "" : "s"} left this month.`;

  return (
    <div className="space-y-5">
      {/* People warning — always shown up front */}
      <div className="rounded-2xl bg-gold-600 border border-pink-200 px-5 sm:px-6 py-4 flex items-start gap-3">
        <UserX size={20} className="text-gray-900 shrink-0 mt-0.5" />
        <div className="text-sm text-gray-900 leading-relaxed">
          <p className="font-display font-semibold">Don&apos;t include photos with people in them.</p>
          <p className="text-gray-700 mt-0.5">Every photo is checked first. A photo with a person in it is flagged and you&apos;ll need to remove it.</p>
        </div>
      </div>

      {phase === "done" && taskId ? (
        <div className="glass-card rounded-2xl p-5 sm:p-6">
          <FittedVideo src={`/api/walkthrough/${taskId}/video`} controls autoPlay muted playsInline className="rounded-xl" />
          <p className="mt-3 flex items-start gap-2 text-sm text-gray-900 font-medium">
            <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-600" />
            {CHECK_LINE}
          </p>
          {progress && progress.dropped.length > 0 && (
            <p className="mt-2 text-sm text-gray-600">
              Photo{progress.dropped.length === 1 ? "" : "s"} {progress.dropped.join(", ")} {progress.dropped.length === 1 ? "was" : "were"} left
              out: the AI couldn&apos;t make a clip that matched {progress.dropped.length === 1 ? "it" : "them"}.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 mt-5">
            <p className="text-sm text-gray-500">Saved to {propertyLabel(property)} below.</p>
            <div className="flex flex-wrap gap-2">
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
                className="inline-flex items-center gap-2 bg-gray-900 text-white font-display font-semibold text-sm px-5 py-2.5 rounded-full shadow-md hover:bg-gray-800 transition-all duration-200"
              >
                <Download size={16} />
                Download
              </a>
            </div>
          </div>
          {photos.length >= MIN_PHOTOS && (
            <div className="mt-4 pt-4 border-t border-pink-100 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-gray-500">
                Not happy with it? Regenerating makes a new video from the same photos. {capReached ? "You've used all of this month's videos." : costNote}
              </p>
              <button
                onClick={handleGenerate}
                disabled={capReached}
                className="inline-flex items-center gap-2 border border-gray-900/20 text-gray-900 font-display font-semibold text-sm px-4 py-2 rounded-full hover:bg-gray-900/5 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <RefreshCw size={15} />
                Regenerate (uses 1 video)
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <TipsAndLimits />
          <div className="glass-card rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h3 className="font-display font-bold text-lg text-gray-900">Photos of {propertyLabel(property)}</h3>
              <span className="text-xs text-gray-500">
                {photos.length} of {MAX_PHOTOS} · at least {MIN_PHOTOS}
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
                  if (dragIndex !== null) return;
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  if (dragIndex !== null) return;
                  e.preventDefault();
                  setDragOver(false);
                  addFiles(e.dataTransfer.files);
                }}
                className={`rounded-2xl border-2 border-dashed px-4 sm:px-6 py-8 text-center cursor-pointer transition-colors ${
                  dragOver ? "border-gray-900 bg-gold-600" : "border-pink-200 hover:bg-navy-800"
                }`}
              >
                {preparing ? (
                  <Loader2 size={26} className="mx-auto text-gray-900 mb-3 animate-spin" />
                ) : (
                  <Upload size={26} className="mx-auto text-gray-900 mb-3" />
                )}
                <p className="font-display font-semibold text-gray-900 text-sm">
                  {preparing ? "Preparing photos…" : "Drop photos here or click to upload"}
                </p>
                <p className="text-gray-500 text-xs mt-1">
                  {ACCEPTED_LABEL} · up to {MAX_FILE_MB} MB each · {MIN_PHOTOS} to {MAX_PHOTOS} photos
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={ACCEPT_ATTR}
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
              </div>
            )}

            {fileErrors.length > 0 && (
              <ul className="mt-3 text-sm text-red-700 space-y-0.5">
                {fileErrors.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}

            {photos.length > 0 && (
              <>
                {canEditPhotos && photos.length > 1 && (
                  <p className="text-xs text-gray-500 mt-4">The video plays the photos in this order. Drag them, or use the arrows, to change it.</p>
                )}
                <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 mt-3">
                  {photos.map((p, i) => {
                    const reason = rejected.get(i);
                    return (
                      <li
                        key={p.preview}
                        draggable={canEditPhotos}
                        onDragStart={(e) => {
                          setDragIndex(i);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragOver={(e) => {
                          if (dragIndex === null) return;
                          e.preventDefault();
                        }}
                        onDrop={(e) => {
                          if (dragIndex === null) return;
                          e.preventDefault();
                          movePhoto(dragIndex, i);
                          setDragIndex(null);
                        }}
                        onDragEnd={() => setDragIndex(null)}
                        className={`relative aspect-[4/3] rounded-xl overflow-hidden bg-navy-700 ${canEditPhotos ? "cursor-grab" : ""} ${
                          reason ? "ring-2 ring-red-500" : dragIndex === i ? "opacity-50" : ""
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element -- object URL */}
                        <img src={p.preview} alt={`Photo ${i + 1}: ${p.name}`} className="w-full h-full object-cover pointer-events-none" draggable={false} />
                        <span className="absolute top-1.5 left-1.5 w-6 h-6 rounded-full bg-gray-900 text-white text-[11px] font-bold flex items-center justify-center">
                          {i + 1}
                        </span>
                        {reason && (
                          <span className="absolute bottom-0 inset-x-0 bg-red-600 text-white text-[11px] font-semibold px-1.5 py-1 text-center">
                            {reason === "person" ? "Person detected" : reason === "aspect_ratio" ? "Bad crop" : "Can't read"}
                          </span>
                        )}
                        {canEditPhotos && (
                          <>
                            <button
                              onClick={() => removePhoto(i)}
                              aria-label={`Remove photo ${i + 1}`}
                              className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-white/90 text-gray-900 flex items-center justify-center hover:bg-white"
                            >
                              <X size={15} />
                            </button>
                            {!reason && photos.length > 1 && (
                              <div className="absolute bottom-1.5 inset-x-1.5 flex justify-between">
                                <button
                                  onClick={() => movePhoto(i, i - 1)}
                                  disabled={i === 0}
                                  aria-label={`Move photo ${i + 1} earlier`}
                                  className="w-8 h-8 rounded-full bg-white/90 text-gray-900 flex items-center justify-center hover:bg-white disabled:invisible"
                                >
                                  <ChevronLeft size={16} />
                                </button>
                                <button
                                  onClick={() => movePhoto(i, i + 1)}
                                  disabled={i === photos.length - 1}
                                  aria-label={`Move photo ${i + 1} later`}
                                  className="w-8 h-8 rounded-full bg-white/90 text-gray-900 flex items-center justify-center hover:bg-white disabled:invisible"
                                >
                                  <ChevronRight size={16} />
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </>
            )}

            {error && (
              <div className="mt-5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 flex items-start gap-2.5 text-sm text-red-800">
                <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p>{error}</p>
                  {hasPersonFlag && <p className="text-red-700 mt-1">Remove the photos marked &quot;Person detected&quot;, then try again.</p>}
                  {rejected.size === 0 && photos.length >= MIN_PHOTOS && !capReached && (
                    <button
                      onClick={handleGenerate}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-red-700 text-white text-xs font-display font-semibold px-3.5 py-1.5 hover:bg-red-800"
                    >
                      <RotateCcw size={13} /> Try again
                    </button>
                  )}
                  {photos.length === 0 && <p className="text-red-700 mt-1">To try again, add your photos above.</p>}
                </div>
              </div>
            )}

            {isBusy ? (
              <div className="mt-6">
                <div className="flex items-center justify-between gap-3 text-sm mb-2">
                  <span className="flex items-center gap-2 text-gray-700 font-medium">
                    <Loader2 size={16} className="animate-spin shrink-0" />
                    {phase === "checking"
                      ? checkBusy
                        ? BUSY_MESSAGE
                        : "Checking your photos…"
                      : progress && progress.clipsTotal > 0
                        ? `Making clips: ${progress.clipsDone} of ${progress.clipsTotal} done`
                        : "Making your walkthrough…"}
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
                      : "Checking for people, then saving your photos. This takes a few seconds."
                    : "Usually takes 3 to 8 minutes. You can leave this page: we'll email you when it's ready."}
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
                          You&apos;ve used all {usage.limit} walkthrough videos for this month. Your allowance resets on {resetLabel()}.
                        </>
                      ) : (
                        <>
                          <span className="font-semibold">
                            {usage.remaining} of {usage.limit}
                          </span>{" "}
                          videos left this month, shared across all your properties. A video that fails doesn&apos;t count.
                        </>
                      )}
                    </p>
                  </div>
                )}
                <fieldset className={usage ? "mt-4" : "mt-6"}>
                  <legend className="font-display font-semibold text-sm text-gray-900">Background music</legend>
                  <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Background music">
                    {MUSIC_CHOICES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        role="radio"
                        aria-checked={music === m.id}
                        onClick={() => setMusic(m.id)}
                        title={m.hint}
                        className={`min-h-11 px-4 rounded-full border text-sm font-display font-semibold transition-colors ${
                          music === m.id ? "border-gray-900 bg-gray-900 text-white" : "border-gray-300 bg-white text-gray-700 hover:border-gray-500"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-xs text-gray-500">Royalty-free tracks we make ourselves, so you can post the video anywhere.</p>
                </fieldset>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-gray-500">
                    {photos.length >= MIN_PHOTOS
                      ? `${photos.length} clips, about ${videoSeconds(photos.length)} seconds. ${costNote}`
                      : `Add at least ${MIN_PHOTOS} photos to get started.`}
                  </p>
                  <button
                    onClick={handleGenerate}
                    disabled={photos.length < MIN_PHOTOS || rejected.size > 0 || capReached || preparing}
                    className="inline-flex items-center gap-2 bg-gray-900 text-white font-display font-semibold text-sm px-5 py-2.5 rounded-full shadow-md hover:bg-gray-800 transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Wand2 size={16} />
                    Generate walkthrough
                  </button>
                </div>
              </>
            )}
          </div>
        </>
      )}

      <SavedVideos propertyId={propertyId} reload={savedVersion} />
    </div>
  );
}

// ---------- Tips and limits ----------

function TipsAndLimits() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-2xl border border-pink-200 bg-white px-5 py-4">
        <p className="flex items-center gap-2 font-display font-semibold text-sm text-gray-900">
          <Lightbulb size={16} /> Tips for a good video
        </p>
        <ul className="mt-2 text-sm text-gray-700 space-y-1 list-disc pl-5">
          <li>Shoot in landscape (sideways).</li>
          <li>Stand in a corner by the doorway to show the most of each room.</li>
          <li>Turn the lights on.</li>
          <li>One photo per room.</li>
          <li>Put the entrance first and outside last.</li>
        </ul>
      </div>
      <div className="rounded-2xl border border-pink-200 bg-white px-5 py-4">
        <p className="flex items-center gap-2 font-display font-semibold text-sm text-gray-900">
          <Video size={16} /> How it works
        </p>
        <ul className="mt-2 text-sm text-gray-700 space-y-1 list-disc pl-5">
          <li>
            {MIN_PHOTOS} to {MAX_PHOTOS} photos. Each becomes its own {CLIP_SECONDS}-second clip, with the camera gliding slowly forward inside that room.
          </li>
          <li>
            Clips flow into each other with a quick dissolve while the camera keeps moving, like one drone flythrough. Nothing is made between
            rooms, so the video never suggests how rooms connect.
          </li>
          <li>
            Up to {videoSeconds(MAX_PHOTOS)} seconds long, {RESOLUTION} in your photos&apos; shape, with calm music or none.
          </li>
          <li>Takes about 3 to 8 minutes. We&apos;ll email you when it&apos;s ready.</li>
        </ul>
      </div>
    </div>
  );
}

// ---------- Saved videos ----------

type ShownVideo = SavedVideo & { src: string | null; download: string | null };

const RECENT_MS = 23 * 60 * 60 * 1000;

// The property's finished videos, newest first. A video that finished but
// isn't in storage yet (made before videos were kept) plays from BytePlus
// while its link lasts, and is saved on the way.
function SavedVideos({ propertyId, reload }: { propertyId: string; reload: number }) {
  const [videos, setVideos] = useState<ShownVideo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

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

  async function remove(taskId: string) {
    setDeleting(taskId);
    setError(null);
    try {
      const res = await fetch(`/api/walkthrough/${taskId}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't delete this video. Please try again.");
      setVideos((prev) => prev?.filter((v) => v.taskId !== taskId) ?? null);
    } catch (err) {
      setError(err instanceof TypeError ? "We couldn't reach AutoBNBs. Check your connection and try again." : (err as Error).message);
    } finally {
      setDeleting(null);
      setConfirming(null);
    }
  }

  if (!videos || videos.length === 0) return error ? <p className="text-sm text-red-700">{error}</p> : null;

  return (
    <section className="glass-card rounded-2xl p-5 sm:p-6">
      <h3 className="font-display font-bold text-lg text-gray-900">Saved walkthroughs</h3>
      <p className="text-xs text-gray-500 mt-0.5">Every walkthrough made for this property, newest first.</p>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      <ul className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-5">
        {videos.map((v) => (
          <li key={v.taskId} className="rounded-xl border border-pink-200 bg-white overflow-hidden">
            {v.src ? (
              <FittedVideo src={v.src} controls playsInline preload="metadata" maxHeight="60vh" />
            ) : (
              <div className="aspect-video bg-gray-100 flex items-center justify-center text-center px-6 text-xs text-gray-500">
                Made before videos were kept. BytePlus&apos;s copy has expired.
              </div>
            )}
            <p className="px-4 pt-2 text-xs text-gray-600">{CHECK_LINE}</p>
            <div className="px-4 py-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-gray-500">{formatDateTime(v.createdAt)}</span>
              {confirming === v.taskId ? (
                <span className="flex items-center gap-1 text-xs">
                  <span className="text-gray-700">Delete this video and its photos?</span>
                  <button
                    onClick={() => remove(v.taskId)}
                    disabled={deleting === v.taskId}
                    className="min-h-11 px-2 font-display font-semibold text-red-700 hover:underline disabled:opacity-50"
                  >
                    {deleting === v.taskId ? "Deleting…" : "Delete"}
                  </button>
                  <button onClick={() => setConfirming(null)} className="min-h-11 px-2 font-display font-semibold text-gray-700 hover:underline">
                    Cancel
                  </button>
                </span>
              ) : (
                <span className="flex items-center">
                  {v.download && (
                    <a
                      href={v.download}
                      download="property-walkthrough.mp4"
                      className="inline-flex items-center gap-1.5 min-h-11 px-3 text-xs font-display font-semibold text-gray-900 hover:underline"
                    >
                      <Download size={14} /> Download
                    </a>
                  )}
                  <button
                    onClick={() => setConfirming(v.taskId)}
                    className="inline-flex items-center gap-1.5 min-h-11 px-3 text-xs font-display font-semibold text-red-700 hover:underline"
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
