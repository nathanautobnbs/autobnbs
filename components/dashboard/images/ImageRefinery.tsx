"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  CloudOff,
  Download,
  ImagePlus,
  Info,
  Lightbulb,
  ListOrdered,
  Loader2,
  Maximize2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { ACCEPT_ATTR, ACCEPTED_LABEL, MAX_FILE_MB, copyForEnhancing, isHeic, prepareFile, rejectReason } from "@/lib/images/browser";
import { createZip } from "@/lib/images/zip";
import { BUSY_MESSAGE, fetchWithBusyRetry } from "@/lib/ai/busy";
import type { SchedulerProperty } from "@/lib/cleaning/types";
import { photoPath, propertyPhotos, type PhotoVersion, type SavedPhoto } from "@/lib/properties/media";
import { currentUserId } from "@/lib/supabase/browser";
import { propertyLabel } from "@/lib/properties/labels";
import CompareSlider from "./CompareSlider";
import UsageBadge, { useUsage } from "../usage/UsageBadge";
import { primaryButton, secondaryButton, sectionHeading, smallButton } from "../cleaning/ui";
import { usePropertySelection } from "../PropertyContext";
import { ChooseProperty } from "../PropertySwitcher";

// The same cap as the database (supabase/property_profiles.sql).
const MAX_PHOTOS = 30;
const AUTO_CONCURRENCY = 3;
// Shown under every enhanced photo.
const CHECK_LINE = "Check this matches the real space before using it.";

type Version = PhotoVersion;
// A version of a photo: a signed link to the saved file, or a local object
// URL with its blob. The blob is fetched when it's needed (enhancing,
// downloading).
type Result = { url: string; blob?: Blob };
type StepStatus = { state: "idle" | "queued" | "working" | "done" | "error"; error?: string };

type Photo = {
  id: string;
  name: string;
  type: SavedPhoto["originalType"];
  original: Result;
  auto?: Result;
  ai?: Result & { tidied: boolean };
  autoStatus: StepStatus;
  aiStatus: StepStatus;
  tidy: boolean; // the "Tidy up" toggle for the next AI enhance
  selected: Version; // what Download and the comparison use
  // Whether it's saved to the property. Unsaved photos still work, just
  // not after leaving the page.
  saved: "saving" | "saved" | "error";
  saveError?: string;
};

type Advice = { coverId: string; coverReason: string; orderIds: string[]; orderReason: string };

const VERSION_LABEL: Record<Version, string> = { original: "Original", auto: "Auto", ai: "AI" };

function versionLabel(photo: Photo, version: Version): string {
  return version === "ai" && photo.ai?.tidied ? "AI + tidied" : VERSION_LABEL[version];
}

// Plain-ASCII file names, so every ZIP tool shows them correctly.
function safeName(name: string): string {
  const base = name.replace(/\.[^.]+$/, "");
  const ascii = base.normalize("NFKD").replace(/[^\x20-\x7e]/g, "");
  return ascii.replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "photo";
}

const EXT: Record<Photo["type"], string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

function downloadName(photo: Photo, version: Version, index?: number): string {
  const prefix = index === undefined ? "" : `${String(index + 1).padStart(2, "0")}-`;
  if (version === "original") return `${prefix}${safeName(photo.name)}.${EXT[photo.type]}`;
  const suffix = version === "ai" ? (photo.ai?.tidied ? "ai-enhanced-tidied" : "ai-enhanced") : "enhanced";
  return `${prefix}${safeName(photo.name)}-${suffix}.jpg`;
}

const isObjectUrl = (url: string) => url.startsWith("blob:");
const revoke = (r?: Result) => r && isObjectUrl(r.url) && URL.revokeObjectURL(r.url);

async function blobOf(r: Result): Promise<Blob> {
  if (r.blob) return r.blob;
  const res = await fetch(r.url);
  if (!res.ok) throw new Error("Couldn't load the saved photo. Reload and try again.");
  r.blob = await res.blob();
  return r.blob;
}

function resultFor(photo: Photo, version: Version): Result {
  if (version === "ai" && photo.ai) return photo.ai;
  if (version === "auto" && photo.auto) return photo.auto;
  return photo.original;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// A small JPEG data URL for photo advice, made in the browser so the full
// photos don't have to be uploaded again. Saved photos come from storage
// on another origin, hence crossOrigin (it allows it).
async function thumbnail(src: string, longEdge = 512): Promise<string> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  const scale = Math.min(1, longEdge / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.75);
}

async function postPhoto(endpoint: string, file: Blob, name: string, fields: Record<string, string> = {}): Promise<Blob> {
  const form = new FormData();
  form.append("photo", await copyForEnhancing(file), name.replace(/\.[^.]+$/, "") + ".jpg");
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  let res: Response;
  try {
    res = await fetch(endpoint, { method: "POST", body: form });
  } catch {
    const err = new Error("Your connection dropped before the photo came back. Check your internet and try again.");
    (err as Error & { code?: string }).code = "network";
    throw err;
  }
  if (res.status === 413) throw new Error("This photo is too large to send. Try a smaller copy.");
  if (!res.ok) {
    const json = await res.json().catch(() => null);
    const err = new Error(json?.error || `Something went wrong (${res.status}).`);
    (err as Error & { code?: string }).code = json?.code;
    throw err;
  }
  return res.blob();
}

const errorText = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

// Photos are saved per property, so with "All properties" selected the
// tool asks which one first.
export default function ImageRefinery({ onAddProperty }: { onAddProperty?: () => void }) {
  const { selected } = usePropertySelection();
  // The one-time photo accuracy notice, ticked before first use.
  const [accepted, setAccepted] = useState<"loading" | "no" | "yes" | "error">("loading");
  useEffect(() => {
    fetch("/api/images/accept")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setAccepted(j.acceptedAt ? "yes" : "no"))
      .catch(() => setAccepted("error"));
  }, []);

  if (accepted === "loading") {
    return (
      <p className="flex items-center gap-2 text-sm text-gray-500">
        <Loader2 size={16} className="animate-spin" /> Loading…
      </p>
    );
  }
  if (accepted !== "yes") return <AccuracyNotice failedToLoad={accepted === "error"} onAccepted={() => setAccepted("yes")} />;
  if (!selected) return <ChooseProperty tool="Image Refinery" onAddProperty={onAddProperty} />;
  return <PropertyImageRefinery key={selected.id} property={selected} onAccuracyRequired={() => setAccepted("no")} />;
}

// Shown once, before the first use: the host ticks it and it's recorded on
// their account with the time (like agreeing to the terms).
function AccuracyNotice({ failedToLoad, onAccepted }: { failedToLoad: boolean; onAccepted: () => void }) {
  const [ticked, setTicked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(failedToLoad ? "Couldn't check whether you've seen this before. Tick it to continue." : null);
  const accept = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/images/accept", { method: "POST" });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || "Couldn't save that. Please try again.");
      onAccepted();
    } catch (err) {
      setError(errorText(err, "Couldn't save that. Please try again."));
      setSaving(false);
    }
  };
  return (
    <div className="glass-card rounded-2xl p-6 max-w-2xl">
      <h3 className={`${sectionHeading} flex items-center gap-2`}>
        <ShieldCheck size={20} /> Before you enhance photos
      </h3>
      <p className="mt-3 text-sm text-gray-800 leading-relaxed">
        Edited photos must accurately show the property. Airbnb requires listing photos to represent the space truthfully.
        Don&apos;t use edits that hide damage or add features that aren&apos;t there.
      </p>
      <label className="mt-4 flex items-start gap-2.5 text-sm text-gray-900 cursor-pointer select-none">
        <input type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)} className="mt-0.5 w-4 h-4 accent-gray-900" />
        <span>I understand, and I&apos;ll check every edited photo matches the real space before I use it.</span>
      </label>
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      <button type="button" onClick={accept} disabled={!ticked || saving} className={`${primaryButton} mt-4`}>
        {saving ? <Loader2 size={16} className="animate-spin" /> : null} Continue
      </button>
    </div>
  );
}

function PropertyImageRefinery({ property, onAccuracyRequired }: { property: SchedulerProperty; onAccuracyRequired: () => void }) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // AI enhances are limited per month (counted by the server).
  const aiUsage = useUsage("ai_enhance");
  const [notice, setNotice] = useState<string | null>(null); // upload limits, bad files
  const [aiNotice, setAiNotice] = useState<string | null>(null); // AI unavailable (e.g. billing)
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [adviceState, setAdviceState] = useState<StepStatus>({ state: "idle" });
  const [autoRunning, setAutoRunning] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  // "AI enhance all": the confirmation (how many it uses, how many are
  // left), then the queue's progress.
  const [confirmAiAll, setConfirmAiAll] = useState(false);
  const [aiQueue, setAiQueue] = useState<{ total: number; finished: number } | null>(null);
  const stopQueue = useRef(false);
  // The photo open full size.
  const [viewing, setViewing] = useState<string | null>(null);
  const [converting, setConverting] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const photosRef = useRef(photos);
  photosRef.current = photos;

  // The property's saved photos.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const saved = await propertyPhotos.list(property.id);
        const urls = await propertyPhotos.signedFor(saved);
        const userId = await currentUserId();
        const pathOf = (p: SavedPhoto, v: Version) => photoPath(userId, p.propertyId, p.id, v);
        if (cancelled) return;
        // A row whose original never reached storage (the upload, and then
        // removing the row, both failed, e.g. the connection dropped) is
        // removed once it's clearly not still uploading, so it doesn't count
        // towards the photo limit.
        const stale = Date.now() - 15 * 60 * 1000;
        for (const p of saved) {
          if (!urls[pathOf(p, "original")] && p.createdAt && Date.parse(p.createdAt) < stale) {
            propertyPhotos.remove(p).catch(() => undefined);
          }
        }
        setPhotos((current) => [
          ...saved
            // A row whose original never made it to storage is skipped.
            .filter((p) => urls[pathOf(p, "original")])
            .map((p): Photo => {
              const path = { original: pathOf(p, "original"), auto: pathOf(p, "auto"), ai: pathOf(p, "ai") };
              return {
                id: p.id,
                name: p.name,
                type: p.originalType,
                original: { url: urls[path.original] },
                auto: p.hasAuto && urls[path.auto] ? { url: urls[path.auto] } : undefined,
                ai: p.hasAi && urls[path.ai] ? { url: urls[path.ai], tidied: p.aiTidied } : undefined,
                autoStatus: { state: p.hasAuto ? "done" : "idle" },
                aiStatus: { state: p.hasAi ? "done" : "idle" },
                tidy: false,
                selected: p.selected,
                saved: "saved",
              };
            }),
          // Anything added while loading.
          ...current,
        ]);
      } catch (err) {
        if (!cancelled) setLoadError(errorText(err, "Couldn't load your saved photos."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [property.id]);

  // Free the photos' object URLs when leaving the page.
  useEffect(
    () => () => {
      for (const p of photosRef.current) {
        revoke(p.original);
        revoke(p.auto);
        revoke(p.ai);
      }
    },
    []
  );

  const patch = (id: string, change: Partial<Photo> | ((p: Photo) => Partial<Photo>)) =>
    setPhotos((list) => list.map((p) => (p.id === id ? { ...p, ...(typeof change === "function" ? change(p) : change) } : p)));

  const isSaved = (id: string) => photosRef.current.find((p) => p.id === id)?.saved === "saved";

  // A change to a saved photo that couldn't be stored: it still shows here,
  // with a note that it isn't saved.
  const saveFailed = (id: string, err: unknown) =>
    patch(id, { saveError: errorText(err, "Couldn't save this change to your account.") });

  // A photo whose first save failed (e.g. the connection dropped): save it again.
  const retrySave = async (id: string) => {
    const index = photosRef.current.findIndex((p) => p.id === id);
    const p = photosRef.current[index];
    if (!p || p.saved !== "error" || !p.original.blob) return;
    patch(id, { saved: "saving", saveError: undefined });
    try {
      await propertyPhotos.create(
        { id: p.id, propertyId: property.id, name: p.name, originalType: p.type, position: index },
        p.original.blob
      );
      patch(id, { saved: "saved" });
    } catch (err) {
      patch(id, { saved: "error", saveError: errorText(err, "Couldn't save this photo to your account.") });
    }
  };

  const persistOrder = (list: Photo[]) => {
    const ids = list.filter((p) => p.saved === "saved").map((p) => p.id);
    propertyPhotos.reorder(ids).catch((err) => setNotice(errorText(err, "Couldn't save the photo order.")));
  };

  // Checks every file before anything is uploaded (type and size), converts
  // HEIC to JPEG in the browser, then saves them one after another so they
  // keep their order.
  const addFiles = async (files: FileList | File[]) => {
    const all = Array.from(files);
    const rejected = all.map((f) => rejectReason(f)).filter((r): r is string => !!r);
    const valid = all.filter((f) => !rejectReason(f));
    const room = MAX_PHOTOS - photosRef.current.length;
    const chosen = valid.slice(0, Math.max(0, room));
    const messages: string[] = [];
    if (rejected.length) messages.push(`Not added: ${rejected.join("; ")}.`);
    if (valid.length > chosen.length) messages.push(`A property can have up to ${MAX_PHOTOS} photos, so ${valid.length - chosen.length} weren't added.`);
    setNotice(messages.join(" ") || null);
    if (chosen.length === 0) return;

    const heic = chosen.filter(isHeic).length;
    if (heic) setConverting(heic);
    const prepared: { file: File; blob: Blob; type: Photo["type"] }[] = [];
    for (const file of chosen) {
      try {
        const { blob, type } = await prepareFile(file);
        prepared.push({ file, blob, type });
      } catch (err) {
        messages.push(errorText(err, `${file.name} couldn't be read.`));
      } finally {
        if (isHeic(file)) setConverting((n) => Math.max(0, n - 1));
      }
    }
    setNotice(messages.join(" ") || null);
    if (prepared.length === 0) return;

    const start = photosRef.current.length;
    const fresh = prepared.map(
      ({ file, blob, type }): Photo => ({
        id: crypto.randomUUID(),
        name: file.name,
        type,
        original: { url: URL.createObjectURL(blob), blob },
        autoStatus: { state: "idle" },
        aiStatus: { state: "idle" },
        tidy: false,
        selected: "original",
        saved: "saving",
      })
    );
    setPhotos((list) => [...list, ...fresh]);
    setAdvice(null); // the old advice no longer covers every photo
    for (let i = 0; i < fresh.length; i++) {
      const p = fresh[i];
      try {
        await propertyPhotos.create(
          { id: p.id, propertyId: property.id, name: p.name, originalType: p.type, position: start + i },
          p.original.blob!
        );
        patch(p.id, { saved: "saved" });
      } catch (err) {
        patch(p.id, { saved: "error", saveError: errorText(err, "Couldn't save this photo to your account.") });
      }
    }
  };

  const removePhoto = async (id: string) => {
    const p = photosRef.current.find((x) => x.id === id);
    if (!p) return;
    if (p.saved === "saved") {
      try {
        await propertyPhotos.remove({ id, propertyId: property.id });
      } catch (err) {
        patch(id, { saveError: errorText(err, "Couldn't delete the photo.") });
        return;
      }
    }
    revoke(p.original);
    revoke(p.auto);
    revoke(p.ai);
    setPhotos((list) => list.filter((x) => x.id !== id));
    setAdvice(null);
  };

  const clearAll = async () => {
    setConfirmClear(false);
    for (const p of photosRef.current) await removePhoto(p.id);
    setNotice(null);
    setAdviceState({ state: "idle" });
  };

  const selectVersion = (photo: Photo, version: Version) => {
    patch(photo.id, { selected: version });
    if (isSaved(photo.id)) propertyPhotos.update(photo.id, { selected: version }).catch((err) => saveFailed(photo.id, err));
  };

  // The first photo is the cover (as on Airbnb).
  const makeCover = (id: string) => {
    const list = photosRef.current;
    const next = [list.find((p) => p.id === id)!, ...list.filter((p) => p.id !== id)];
    setPhotos(next);
    persistOrder(next);
  };

  // ---------- Auto enhance (free, no AI) ----------

  const autoEnhanceOne = async (photo: Photo) => {
    patch(photo.id, { autoStatus: { state: "working" } });
    try {
      const blob = await postPhoto("/api/images/enhance", await blobOf(photo.original), photo.name, { propertyId: property.id });
      const url = URL.createObjectURL(blob);
      const selected: Version = photosRef.current.find((p) => p.id === photo.id)?.selected === "ai" ? "ai" : "auto";
      patch(photo.id, (p) => {
        revoke(p.auto);
        return { auto: { blob, url }, autoStatus: { state: "done" }, selected };
      });
      if (isSaved(photo.id)) {
        propertyPhotos
          .saveVersion({ id: photo.id, propertyId: property.id }, "auto", blob)
          .then(() => propertyPhotos.update(photo.id, { selected }))
          .catch((err) => saveFailed(photo.id, err));
      }
    } catch (err) {
      if ((err as Error & { code?: string }).code === "accuracy_required") return onAccuracyRequired();
      patch(photo.id, { autoStatus: { state: "error", error: errorText(err, "Couldn't enhance this photo. Please try again.") } });
    }
  };

  const autoEnhanceAll = async () => {
    const queue = photosRef.current.filter((p) => p.autoStatus.state !== "done");
    setAutoRunning(true);
    // A few at a time: quick overall, without one huge upload.
    const workers = Array.from({ length: AUTO_CONCURRENCY }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        if (photosRef.current.some((p) => p.id === next!.id)) await autoEnhanceOne(next);
      }
    });
    await Promise.all(workers);
    setAutoRunning(false);
  };

  // ---------- AI enhance (optional, per photo) ----------

  // Returns false when the queue should stop (limit reached, account problem).
  const aiEnhance = async (photo: Photo): Promise<boolean> => {
    const tidied = photo.tidy;
    patch(photo.id, { aiStatus: { state: "working" } });
    try {
      const blob = await postPhoto("/api/images/ai-enhance", await blobOf(photo.original), photo.name, {
        propertyId: property.id,
        ...(tidied ? { tidy: "1" } : {}),
      });
      const url = URL.createObjectURL(blob);
      patch(photo.id, (p) => {
        revoke(p.ai);
        return { ai: { blob, url, tidied }, aiStatus: { state: "done" }, selected: "ai" };
      });
      setAiNotice(null);
      if (isSaved(photo.id)) {
        propertyPhotos
          .saveVersion({ id: photo.id, propertyId: property.id }, "ai", blob, tidied)
          .catch((err) => saveFailed(photo.id, err));
      }
      return true;
    } catch (err) {
      const code = (err as Error & { code?: string }).code;
      const message = errorText(err, "AI enhance didn't work. Please try again.");
      if (code === "accuracy_required") {
        onAccuracyRequired();
        return false;
      }
      // Account problems and the monthly limit affect every photo, so say
      // it once at the top.
      if (code === "byteplus_account" || code === "byteplus_missing" || code === "usage_limit") {
        setAiNotice(message);
        patch(photo.id, { aiStatus: { state: "idle" } });
        return false;
      }
      patch(photo.id, { aiStatus: { state: "error", error: message } });
      return true;
    } finally {
      aiUsage.refresh();
    }
  };

  // ---------- AI enhance all (a queue, one photo at a time) ----------

  const aiCandidates = () => photosRef.current.filter((p) => !p.ai && p.aiStatus.state !== "working");
  const aiLeft = aiUsage.usage ? Math.max(0, Math.floor(aiUsage.usage.remaining)) : null;

  const aiEnhanceAll = async () => {
    setConfirmAiAll(false);
    const left = aiLeft ?? Infinity;
    const queue = aiCandidates().slice(0, left === Infinity ? undefined : left);
    if (queue.length === 0) return;
    stopQueue.current = false;
    for (const p of queue) patch(p.id, { aiStatus: { state: "queued" } });
    setAiQueue({ total: queue.length, finished: 0 });
    for (let i = 0; i < queue.length; i++) {
      const current = photosRef.current.find((p) => p.id === queue[i].id);
      if (!current || stopQueue.current) break;
      const keepGoing = await aiEnhance(current);
      setAiQueue({ total: queue.length, finished: i + 1 });
      if (!keepGoing) break;
    }
    // Anything not reached goes back to how it was.
    for (const p of queue) {
      const now = photosRef.current.find((x) => x.id === p.id);
      if (now?.aiStatus.state === "queued") patch(p.id, { aiStatus: { state: "idle" } });
    }
    setAiQueue(null);
  };

  // ---------- Photo advice ----------

  // The AI service is busy and the advice request is waiting to retry.
  const [adviceBusy, setAdviceBusy] = useState(false);

  const getAdvice = async () => {
    const list = photosRef.current;
    setAdviceState({ state: "working" });
    try {
      const thumbs = await Promise.all(list.map((p) => thumbnail((p.ai ?? p.auto ?? p.original).url)));
      const res = await fetchWithBusyRetry(
        () =>
          fetch("/api/images/advice", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ thumbs }),
          }),
        (info) => setAdviceBusy(!!info)
      );
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        if (json?.code === "ai_busy") throw new Error("The AI service is still busy. Try again in a minute.");
        if (json?.code === "gateway_billing" || json?.code === "gateway_missing") {
          setAiNotice(json.error);
          setAdviceState({ state: "idle" });
          return;
        }
        throw new Error(json?.error || "Couldn't get advice.");
      }
      setAdvice({
        coverId: list[json.cover.index].id,
        coverReason: json.cover.reason,
        orderIds: (json.order as number[]).map((i) => list[i].id),
        orderReason: json.orderReason,
      });
      setAdviceState({ state: "done" });
      setAiNotice(null);
    } catch (err) {
      setAdviceState({ state: "error", error: errorText(err, "Couldn't get advice.") });
    }
  };

  const applyOrder = () => {
    if (!advice) return;
    const next = advice.orderIds.map((id) => photosRef.current.find((p) => p.id === id)).filter((p): p is Photo => !!p);
    setPhotos(next);
    persistOrder(next);
  };

  // ---------- Downloads ----------

  const downloadOne = async (photo: Photo) => {
    try {
      saveBlob(await blobOf(resultFor(photo, photo.selected)), downloadName(photo, photo.selected));
    } catch (err) {
      saveFailed(photo.id, err);
    }
  };

  const downloadAll = async () => {
    setZipping(true);
    try {
      const files = await Promise.all(
        photosRef.current.map(async (p, i) => ({ name: downloadName(p, p.selected, i), data: await blobOf(resultFor(p, p.selected)) }))
      );
      saveBlob(await createZip(files), "listing-photos.zip");
    } catch (err) {
      setNotice(errorText(err, "Couldn't make the ZIP."));
    } finally {
      setZipping(false);
    }
  };

  const done = photos.filter((p) => p.autoStatus.state === "done").length;
  const working = photos.filter((p) => p.autoStatus.state === "working").length;
  const coverPhoto = advice ? photos.find((p) => p.id === advice.coverId) : undefined;
  const orderApplied = !!advice && advice.orderIds.every((id, i) => photos[i]?.id === id);

  return (
    <div className="space-y-6">
      <p className="rounded-2xl bg-gold-600 border border-pink-200 px-5 py-3.5 flex items-start gap-3 text-sm text-gray-800">
        <Info size={18} className="shrink-0 mt-px" />
        Enhancements keep your photos accurate. Airbnb requires photos to reflect the real property.
      </p>

      {/* Upload */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          addFiles(e.dataTransfer.files);
        }}
        className={`glass-card rounded-2xl p-6 transition-colors ${dragging ? "ring-2 ring-gray-900" : ""}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className={sectionHeading}>Listing photos</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              {propertyLabel(property)} · {photos.length}/{MAX_PHOTOS} photos · saved to this property
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={ACCEPT_ATTR}
              className="sr-only"
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <button type="button" onClick={() => fileInput.current?.click()} disabled={photos.length >= MAX_PHOTOS || loading} className={secondaryButton}>
              <ImagePlus size={15} /> Add photos
            </button>
            {photos.length > 0 &&
              (confirmClear ? (
                <>
                  <button type="button" onClick={clearAll} className={`${secondaryButton} text-red-700 border-red-200 hover:bg-red-50`}>
                    <Trash2 size={15} /> Delete all {photos.length}
                  </button>
                  <button type="button" onClick={() => setConfirmClear(false)} className={secondaryButton}>
                    Keep
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setConfirmClear(true)} disabled={autoRunning} className={secondaryButton}>
                  <Trash2 size={15} /> Clear all
                </button>
              ))}
          </div>
        </div>
        {confirmClear && (
          <p className="mt-3 text-sm text-red-700">This deletes every saved photo for this property, and their enhanced versions.</p>
        )}

        {photos.length > 0 && (
          <div className="mt-5 pt-5 border-t border-pink-100 flex flex-wrap items-center gap-2">
            <button type="button" onClick={autoEnhanceAll} disabled={autoRunning || done === photos.length} className={primaryButton}>
              {autoRunning ? <Loader2 size={16} className="animate-spin" /> : <Wand2 size={16} />}
              {autoRunning
                ? `Enhancing ${done + working}/${photos.length}…`
                : done === photos.length
                  ? "All photos enhanced"
                  : `Auto enhance all (${photos.length - done})`}
            </button>
            <button
              type="button"
              onClick={() => (aiQueue ? (stopQueue.current = true) : setConfirmAiAll(true))}
              disabled={!aiQueue && (aiCandidates().length === 0 || aiUsage.limitReached)}
              className={secondaryButton}
            >
              {aiQueue ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
              {aiQueue ? `AI enhancing ${Math.min(aiQueue.finished + 1, aiQueue.total)}/${aiQueue.total}… (stop after this one)` : `AI enhance all (${aiCandidates().length})`}
            </button>
            <button type="button" onClick={getAdvice} disabled={photos.length < 2 || adviceState.state === "working"} className={secondaryButton}>
              {adviceState.state === "working" ? <Loader2 size={15} className="animate-spin" /> : <Lightbulb size={15} />}
              {adviceBusy ? BUSY_MESSAGE : "Get photo advice"}
            </button>
            <button type="button" onClick={downloadAll} disabled={zipping || autoRunning} className={secondaryButton}>
              {zipping ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
              Download all (ZIP)
            </button>
            <span className="text-xs text-gray-500 w-full sm:w-auto sm:ml-1">Auto enhance is free and doesn&apos;t use AI.</span>
            <UsageBadge usage={aiUsage.usage} className="w-full" />
          </div>
        )}

        {confirmAiAll && (
          <div className="mt-4 rounded-xl bg-gold-600/40 border border-pink-200 p-4 text-sm text-gray-800">
            {(() => {
              const n = aiCandidates().length;
              const left = aiLeft;
              const runs = left === null ? n : Math.min(n, left);
              const tidy = aiCandidates().slice(0, runs).filter((p) => p.tidy).length;
              return (
                <>
                  <p>
                    This will AI enhance <strong>{runs}</strong> photo{runs === 1 ? "" : "s"}, one at a time
                    {tidy ? ` (${tidy} with Tidy up, about 2 minutes each)` : ""}, using {runs} of your AI enhances.
                    {left !== null && <> You have <strong>{left}</strong> left this month.</>}
                  </p>
                  {left !== null && n > left && (
                    <p className="mt-1 text-red-700">Only the first {left} will be enhanced. The rest stay as they are.</p>
                  )}
                  <p className="mt-1 text-gray-600">A photo that fails doesn&apos;t use one. {CHECK_LINE}</p>
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={aiEnhanceAll} disabled={runs === 0} className={primaryButton}>
                      <Sparkles size={15} /> Start ({runs})
                    </button>
                    <button type="button" onClick={() => setConfirmAiAll(false)} className={secondaryButton}>
                      Cancel
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {loading ? (
          <p className="mt-5 flex items-center gap-2 text-sm text-gray-500">
            <Loader2 size={16} className="animate-spin" /> Loading saved photos…
          </p>
        ) : (
          photos.length === 0 && (
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="mt-5 w-full rounded-2xl border-2 border-dashed border-pink-200 hover:border-gray-900/30 px-6 py-12 text-center transition-colors"
            >
              <ImagePlus size={28} className="mx-auto mb-2 text-gray-400" />
              <span className="block text-sm font-semibold text-gray-900">Drop up to {MAX_PHOTOS} listing photos here</span>
              <span className="block text-xs text-gray-500 mt-1">or click to browse. They&apos;re saved to this property.</span>
              <span className="block text-xs text-gray-500 mt-1">
                {ACCEPTED_LABEL} · up to {MAX_FILE_MB} MB each
              </span>
            </button>
          )
        )}
        {photos.length > 0 && (
          <p className="mt-2 text-xs text-gray-500">
            {ACCEPTED_LABEL} · up to {MAX_FILE_MB} MB each · several at once
          </p>
        )}
        {converting > 0 && (
          <p className="mt-3 flex items-center gap-2 text-sm text-gray-600">
            <Loader2 size={15} className="animate-spin" /> Converting {converting} HEIC photo{converting === 1 ? "" : "s"}…
          </p>
        )}
        {loadError && <p className="mt-3 text-sm text-red-700">{loadError}</p>}
        {notice && <p className="mt-3 text-sm text-red-700">{notice}</p>}
      </div>

      {aiNotice && (
        <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 flex items-start gap-2.5 text-sm text-red-800">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span className="flex-1">
            {aiNotice} <strong>Auto enhance still works.</strong>
          </span>
          <button type="button" onClick={() => setAiNotice(null)} aria-label="Dismiss" className="p-0.5 rounded hover:bg-red-100">
            <X size={15} />
          </button>
        </div>
      )}

      {adviceState.state === "error" && (
        <p className="flex items-start gap-2 text-sm text-red-700">
          <AlertCircle size={16} className="shrink-0 mt-0.5" /> {adviceState.error}
        </p>
      )}

      {advice && coverPhoto && (
        <div className="glass-card rounded-2xl p-6">
          <h3 className={`${sectionHeading} mb-4`}>Photo advice</h3>
          <div className="flex flex-col sm:flex-row gap-5">
            {/* eslint-disable-next-line @next/next/no-img-element -- object URL or signed storage link */}
            <img src={(coverPhoto.ai ?? coverPhoto.auto ?? coverPhoto.original).url} alt="Suggested cover photo" className="w-full sm:w-48 aspect-[4/3] object-cover rounded-xl" />
            <div className="flex-1 space-y-3">
              <div>
                <p className="text-xs font-display font-semibold text-gray-500 uppercase tracking-widest flex items-center gap-1.5">
                  <Star size={13} /> Best cover photo
                </p>
                <p className="text-sm text-gray-900 mt-1">
                  <strong>{coverPhoto.name}</strong>: {advice.coverReason}
                </p>
              </div>
              <div>
                <p className="text-xs font-display font-semibold text-gray-500 uppercase tracking-widest flex items-center gap-1.5">
                  <ListOrdered size={13} /> Recommended order
                </p>
                <p className="text-sm text-gray-700 mt-1">{advice.orderReason}</p>
              </div>
              <button type="button" onClick={applyOrder} disabled={orderApplied} className={secondaryButton}>
                <ListOrdered size={15} /> {orderApplied ? "Photos are in this order" : "Use this order"}
              </button>
            </div>
          </div>
        </div>
      )}

      {photos.length > 0 && (
        <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {photos.map((photo, index) => (
            <PhotoCard
              key={photo.id}
              photo={photo}
              index={index}
              isCover={advice ? advice.coverId === photo.id : index === 0}
              onSelect={(v) => selectVersion(photo, v)}
              onAutoEnhance={() => autoEnhanceOne(photo)}
              onAiEnhance={() => void aiEnhance(photo)}
              onView={() => setViewing(photo.id)}
              onTidyChange={(tidy) => patch(photo.id, { tidy })}
              aiLimitReached={aiUsage.limitReached}
              onRemove={() => removePhoto(photo.id)}
              onRetrySave={() => void retrySave(photo.id)}
              onDownload={() => downloadOne(photo)}
              onMakeCover={index > 0 ? () => makeCover(photo.id) : undefined}
              busy={autoRunning || !!aiQueue}
            />
          ))}
        </ul>
      )}

      {(() => {
        const photo = viewing ? photos.find((p) => p.id === viewing) : undefined;
        return photo ? <FullSize photo={photo} onClose={() => setViewing(null)} /> : null;
      })()}
    </div>
  );
}

function PhotoCard({
  photo,
  index,
  isCover,
  onSelect,
  onAutoEnhance,
  onAiEnhance,
  onTidyChange,
  onRemove,
  onRetrySave,
  onDownload,
  onMakeCover,
  onView,
  busy,
  aiLimitReached,
}: {
  onView: () => void;
  photo: Photo;
  index: number;
  isCover: boolean;
  onSelect: (v: Version) => void;
  onAutoEnhance: () => void;
  onAiEnhance: () => void;
  onTidyChange: (tidy: boolean) => void;
  onRemove: () => void;
  onRetrySave: () => void;
  onDownload: () => void;
  onMakeCover?: () => void;
  busy: boolean;
  aiLimitReached: boolean;
}) {
  const versions: Version[] = ["original", ...(photo.auto ? (["auto"] as const) : []), ...(photo.ai ? (["ai"] as const) : [])];
  const after = photo.selected === "ai" ? photo.ai : photo.selected === "auto" ? photo.auto : undefined;
  const working = photo.autoStatus.state === "working" || photo.aiStatus.state === "working";
  const queued = photo.aiStatus.state === "queued";
  const aiError = photo.aiStatus.state === "error" ? photo.aiStatus.error : undefined;
  const autoError = photo.autoStatus.state === "error" ? photo.autoStatus.error : undefined;

  return (
    <li className="glass-card rounded-2xl overflow-hidden flex flex-col">
      <div className="relative">
        {after ? (
          <CompareSlider beforeUrl={photo.original.url} afterUrl={after.url} afterLabel={photo.selected === "ai" ? (photo.ai?.tidied ? "AI enhanced + tidied" : "AI enhanced") : "Enhanced"} alt={photo.name} />
        ) : (
          <div className="relative aspect-[4/3] bg-gray-100">
            {/* eslint-disable-next-line @next/next/no-img-element -- object URL or signed storage link */}
            <img src={photo.original.url} alt={photo.name} className="absolute inset-0 w-full h-full object-contain" />
          </div>
        )}
        <span className="absolute bottom-2 left-2 w-7 h-7 rounded-full bg-gray-900 text-white text-xs font-bold flex items-center justify-center pointer-events-none">
          {index + 1}
        </span>
        <button
          type="button"
          onClick={onView}
          aria-label={`View ${photo.name} full size`}
          className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-gray-900/70 hover:bg-gray-900 text-white text-[11px] font-display font-semibold px-2.5 py-1"
        >
          <Maximize2 size={11} /> Full size
        </button>
        {queued && !working && (
          <span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-gray-900/70 text-white text-[11px] font-display font-semibold px-2.5 py-1 pointer-events-none">
            Waiting in queue
          </span>
        )}
        {isCover && (
          <span className="absolute bottom-2 left-11 inline-flex items-center gap-1 rounded-full bg-amber-400 text-gray-900 text-[11px] font-display font-bold px-2.5 py-1 pointer-events-none">
            <Star size={11} /> Cover
          </span>
        )}
        {working && (
          <div className="absolute inset-0 bg-white/60 flex items-center justify-center gap-2 text-sm font-semibold text-gray-900">
            <Loader2 size={18} className="animate-spin" />
            {photo.aiStatus.state === "working" ? (photo.tidy ? "AI enhancing and tidying… (about 2 min)" : "AI enhancing…") : "Enhancing…"}
          </div>
        )}
      </div>

      <div className="p-4 flex flex-col gap-3 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold text-gray-900 truncate" title={photo.name}>
            {photo.name}
          </p>
          <button type="button" onClick={onRemove} disabled={working || photo.saved === "saving"} aria-label={`Remove ${photo.name}`} className="shrink-0 -m-2 w-11 h-11 flex items-center justify-center rounded-full text-gray-400 hover:bg-gold-600 hover:text-gray-900">
            <X size={15} />
          </button>
        </div>

        {photo.saved === "saving" && (
          <p className="flex items-center gap-1.5 text-xs text-gray-500">
            <Loader2 size={13} className="animate-spin" /> Saving to this property…
          </p>
        )}
        {photo.saveError && (
          <p className="flex items-start gap-1.5 text-xs text-red-700">
            <CloudOff size={13} className="shrink-0 mt-px" /> <span className="flex-1">{photo.saveError}</span>
            {photo.saved === "error" && (
              <button type="button" onClick={onRetrySave} className={`${smallButton} shrink-0 bg-red-600 text-white hover:bg-red-700`}>
                <RotateCcw size={12} /> Try again
              </button>
            )}
          </p>
        )}

        {versions.length > 1 && (
          <div className="inline-flex self-start rounded-full bg-gray-900/8 p-1" role="radiogroup" aria-label={`Version of ${photo.name} to compare and download`}>
            {versions.map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={photo.selected === v}
                onClick={() => onSelect(v)}
                className={`px-3 py-1 rounded-full text-xs font-display font-semibold transition-colors ${
                  photo.selected === v ? "bg-gray-900 text-white" : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {versionLabel(photo, v)}
              </button>
            ))}
          </div>
        )}

        <label className="flex items-start gap-2 text-xs text-gray-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={photo.tidy}
            onChange={(e) => onTidyChange(e.target.checked)}
            disabled={working}
            className="mt-px accent-gray-900"
          />
          <span>
            <span className="font-semibold text-gray-900">Tidy up</span> with AI enhance: removes people and loose, movable clutter
            (personal items, bags, cords, dishes, laundry, rubbish). It never hides damage or wear. Check the result before using it.
          </span>
        </label>

        {after && <p className="text-xs text-gray-600">{CHECK_LINE}</p>}

        {(aiError || autoError) && (
          <div className="flex items-start gap-1.5 text-xs text-red-700">
            <AlertCircle size={13} className="shrink-0 mt-px" />
            <span className="flex-1">{aiError ?? autoError}</span>
            <button
              type="button"
              onClick={aiError ? onAiEnhance : onAutoEnhance}
              disabled={working || busy || (!!aiError && aiLimitReached)}
              className={`${smallButton} shrink-0 bg-red-600 text-white hover:bg-red-700`}
            >
              <RotateCcw size={12} /> Try again
            </button>
          </div>
        )}

        <div className="mt-auto flex flex-wrap gap-2">
          {photo.autoStatus.state !== "done" && (
            <button type="button" onClick={onAutoEnhance} disabled={working || busy} className={`${smallButton} bg-gray-900 text-white hover:bg-gray-800`}>
              <Wand2 size={13} /> Auto enhance
            </button>
          )}
          <button
            type="button"
            onClick={onAiEnhance}
            disabled={working || queued || busy || aiLimitReached}
            title={aiLimitReached ? "You've used all your AI enhances this month." : undefined}
            className={`${smallButton} bg-gray-900/8 border border-gray-900/15 text-gray-900 hover:bg-gray-900/15`}>
            <Wand2 size={13} /> {photo.ai ? "Redo AI enhance" : "AI enhance"}
          </button>
          <button type="button" onClick={onDownload} disabled={working} className={`${smallButton} bg-gray-900/8 border border-gray-900/15 text-gray-900 hover:bg-gray-900/15`}>
            <Download size={13} /> Download {photo.selected === "original" ? "original" : versionLabel(photo, photo.selected)}
          </button>
          {onMakeCover && (
            <button type="button" onClick={onMakeCover} disabled={working} className={`${smallButton} bg-gray-900/8 border border-gray-900/15 text-gray-900 hover:bg-gray-900/15`}>
              <Star size={13} /> Make cover
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

// One photo full size, with a toggle between the original and the version
// chosen on its card.
function FullSize({ photo, onClose }: { photo: Photo; onClose: () => void }) {
  const edited = photo.selected !== "original" ? resultFor(photo, photo.selected) : undefined;
  const [show, setShow] = useState<"edited" | "original">(edited ? "edited" : "original");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    // The page behind doesn't scroll while the photo is open.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);
  const src = show === "edited" && edited ? edited.url : photo.original.url;
  // On <body>, so nothing on the page (the site header) can sit above it.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`${photo.name}, full size`} className="fixed inset-0 z-[100] bg-gray-950 flex flex-col">
      <div className="flex items-center justify-between gap-3 px-4 py-3 text-white">
        <p className="text-sm font-semibold truncate">{photo.name}</p>
        <div className="flex items-center gap-2">
          {edited && (
            <div className="inline-flex rounded-full bg-white/10 p-1" role="radiogroup" aria-label="Version to view">
              {(["original", "edited"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={show === v}
                  onClick={() => setShow(v)}
                  className={`px-3 py-1 rounded-full text-xs font-display font-semibold ${show === v ? "bg-white text-gray-900" : "text-white/80 hover:text-white"}`}
                >
                  {v === "original" ? "Original" : versionLabel(photo, photo.selected)}
                </button>
              ))}
            </div>
          )}
          <button type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 flex items-center justify-center rounded-full hover:bg-white/10">
            <X size={20} />
          </button>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-auto flex items-center justify-center p-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- object URL or signed storage link */}
        <img src={src} alt={`${photo.name}, ${show}`} className="max-w-full max-h-full object-contain" />
      </div>
      {edited && <p className="px-4 pb-4 text-center text-xs text-white/70">{CHECK_LINE}</p>}
    </div>,
    document.body
  );
}
