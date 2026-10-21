"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Download,
  ImagePlus,
  Info,
  Lightbulb,
  ListOrdered,
  Loader2,
  Star,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { createZip } from "@/lib/images/zip";
import CompareSlider from "./CompareSlider";
import UsageBadge, { useUsage } from "../usage/UsageBadge";
import { primaryButton, secondaryButton, sectionHeading, smallButton } from "../cleaning/ui";

const MAX_PHOTOS = 30;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const ACCEPTED_EXT = /\.(jpe?g|png|webp)$/i;
const AUTO_CONCURRENCY = 3;

type Version = "original" | "auto" | "ai";
type Result = { blob: Blob; url: string };
type StepStatus = { state: "idle" | "working" | "done" | "error"; error?: string };

type Photo = {
  id: string;
  name: string;
  file: File;
  originalUrl: string;
  auto?: Result;
  ai?: Result & { tidied: boolean };
  autoStatus: StepStatus;
  aiStatus: StepStatus;
  tidy: boolean; // the "Tidy up" toggle for the next AI enhance
  selected: Version; // what Download and the comparison use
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

function downloadName(photo: Photo, version: Version, index?: number): string {
  const prefix = index === undefined ? "" : `${String(index + 1).padStart(2, "0")}-`;
  if (version === "original") {
    const ext = photo.name.match(/\.(jpe?g|png|webp)$/i)?.[1].toLowerCase() ?? "jpg";
    return `${prefix}${safeName(photo.name)}.${ext}`;
  }
  const suffix = version === "ai" ? (photo.ai?.tidied ? "ai-enhanced-tidied" : "ai-enhanced") : "enhanced";
  return `${prefix}${safeName(photo.name)}-${suffix}.jpg`;
}

function blobFor(photo: Photo, version: Version): Blob {
  if (version === "ai" && photo.ai) return photo.ai.blob;
  if (version === "auto" && photo.auto) return photo.auto.blob;
  return photo.file;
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
// photos don't have to be uploaded again.
async function thumbnail(src: string, longEdge = 512): Promise<string> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const scale = Math.min(1, longEdge / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.75);
}

async function postPhoto(endpoint: string, file: File, fields: Record<string, string> = {}): Promise<Blob> {
  const form = new FormData();
  form.append("photo", file);
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  const res = await fetch(endpoint, { method: "POST", body: form });
  if (!res.ok) {
    const json = await res.json().catch(() => null);
    const err = new Error(json?.error || `Something went wrong (${res.status}).`);
    (err as Error & { code?: string }).code = json?.code;
    throw err;
  }
  return res.blob();
}

export default function ImageRefinery() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  // AI enhances are limited per month (counted by the server).
  const aiUsage = useUsage("ai_enhance");
  const [notice, setNotice] = useState<string | null>(null); // upload limits, bad files
  const [aiNotice, setAiNotice] = useState<string | null>(null); // AI unavailable (e.g. billing)
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [adviceState, setAdviceState] = useState<StepStatus>({ state: "idle" });
  const [autoRunning, setAutoRunning] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const photosRef = useRef(photos);
  photosRef.current = photos;

  // Free the photos' object URLs when leaving the page.
  useEffect(
    () => () => {
      for (const p of photosRef.current) {
        URL.revokeObjectURL(p.originalUrl);
        if (p.auto) URL.revokeObjectURL(p.auto.url);
        if (p.ai) URL.revokeObjectURL(p.ai.url);
      }
    },
    []
  );

  const patch = (id: string, change: Partial<Photo> | ((p: Photo) => Partial<Photo>)) =>
    setPhotos((list) => list.map((p) => (p.id === id ? { ...p, ...(typeof change === "function" ? change(p) : change) } : p)));

  const addFiles = (files: FileList | File[]) => {
    const all = Array.from(files);
    const valid = all.filter((f) => ACCEPTED_TYPES.includes(f.type) || ACCEPTED_EXT.test(f.name));
    const room = MAX_PHOTOS - photosRef.current.length;
    const added = valid.slice(0, Math.max(0, room));
    const messages: string[] = [];
    if (valid.length < all.length) messages.push(`${all.length - valid.length} file(s) skipped: only JPG, PNG and WebP photos are supported.`);
    if (valid.length > added.length) messages.push(`Only ${MAX_PHOTOS} photos at a time, so ${valid.length - added.length} weren't added.`);
    setNotice(messages.join(" ") || null);
    if (added.length === 0) return;
    setPhotos((list) => [
      ...list,
      ...added.map((file) => ({
        id: crypto.randomUUID(),
        name: file.name,
        file,
        originalUrl: URL.createObjectURL(file),
        autoStatus: { state: "idle" as const },
        aiStatus: { state: "idle" as const },
        tidy: false,
        selected: "original" as Version,
      })),
    ]);
    setAdvice(null); // the old advice no longer covers every photo
  };

  const removePhoto = (id: string) => {
    const p = photosRef.current.find((x) => x.id === id);
    if (p) {
      URL.revokeObjectURL(p.originalUrl);
      if (p.auto) URL.revokeObjectURL(p.auto.url);
      if (p.ai) URL.revokeObjectURL(p.ai.url);
    }
    setPhotos((list) => list.filter((x) => x.id !== id));
    setAdvice(null);
  };

  const clearAll = () => {
    for (const p of photosRef.current) removePhoto(p.id);
    setNotice(null);
    setAdviceState({ state: "idle" });
  };

  // ---------- Auto enhance (free, no AI) ----------

  const autoEnhanceOne = async (photo: Photo) => {
    patch(photo.id, { autoStatus: { state: "working" } });
    try {
      const blob = await postPhoto("/api/images/enhance", photo.file);
      const url = URL.createObjectURL(blob);
      patch(photo.id, (p) => {
        if (p.auto) URL.revokeObjectURL(p.auto.url);
        return { auto: { blob, url }, autoStatus: { state: "done" }, selected: p.selected === "ai" ? "ai" : "auto" };
      });
    } catch (err) {
      patch(photo.id, { autoStatus: { state: "error", error: err instanceof Error ? err.message : "Couldn't enhance." } });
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

  const aiEnhance = async (photo: Photo) => {
    const tidied = photo.tidy;
    patch(photo.id, { aiStatus: { state: "working" } });
    try {
      const blob = await postPhoto("/api/images/ai-enhance", photo.file, tidied ? { tidy: "1" } : {});
      const url = URL.createObjectURL(blob);
      patch(photo.id, (p) => {
        if (p.ai) URL.revokeObjectURL(p.ai.url);
        return { ai: { blob, url, tidied }, aiStatus: { state: "done" }, selected: "ai" };
      });
      setAiNotice(null);
    } catch (err) {
      const code = (err as Error & { code?: string }).code;
      const message = err instanceof Error ? err.message : "AI enhance failed.";
      // Account problems and the monthly limit affect every photo, so say
      // it once at the top.
      if (code === "byteplus_account" || code === "byteplus_missing" || code === "usage_limit") {
        setAiNotice(message);
        patch(photo.id, { aiStatus: { state: "idle" } });
      } else {
        patch(photo.id, { aiStatus: { state: "error", error: message } });
      }
    } finally {
      aiUsage.refresh();
    }
  };

  // ---------- Photo advice ----------

  const getAdvice = async () => {
    const list = photosRef.current;
    setAdviceState({ state: "working" });
    try {
      const thumbs = await Promise.all(list.map((p) => thumbnail(p.ai?.url ?? p.auto?.url ?? p.originalUrl)));
      const res = await fetch("/api/images/advice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ thumbs }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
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
      setAdviceState({ state: "error", error: err instanceof Error ? err.message : "Couldn't get advice." });
    }
  };

  const applyOrder = () => {
    if (!advice) return;
    setPhotos((list) => advice.orderIds.map((id) => list.find((p) => p.id === id)).filter((p): p is Photo => !!p));
  };

  // ---------- Downloads ----------

  const downloadAll = async () => {
    setZipping(true);
    try {
      const files = photosRef.current.map((p, i) => ({ name: downloadName(p, p.selected, i), data: blobFor(p, p.selected) }));
      saveBlob(await createZip(files), "listing-photos.zip");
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
              {photos.length}/{MAX_PHOTOS} photos · JPG, PNG or WebP · drag and drop or browse
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInput}
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <button type="button" onClick={() => fileInput.current?.click()} disabled={photos.length >= MAX_PHOTOS} className={secondaryButton}>
              <ImagePlus size={15} /> Add photos
            </button>
            {photos.length > 0 && (
              <button type="button" onClick={clearAll} disabled={autoRunning} className={secondaryButton}>
                <Trash2 size={15} /> Clear all
              </button>
            )}
          </div>
        </div>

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
            <button type="button" onClick={getAdvice} disabled={photos.length < 2 || adviceState.state === "working"} className={secondaryButton}>
              {adviceState.state === "working" ? <Loader2 size={15} className="animate-spin" /> : <Lightbulb size={15} />}
              Get photo advice
            </button>
            <button type="button" onClick={downloadAll} disabled={zipping || autoRunning} className={secondaryButton}>
              {zipping ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
              Download all (ZIP)
            </button>
            <span className="text-xs text-gray-500 w-full sm:w-auto sm:ml-1">Auto enhance is free and doesn&apos;t use AI.</span>
            <UsageBadge usage={aiUsage.usage} className="w-full" />
          </div>
        )}

        {photos.length === 0 && (
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="mt-5 w-full rounded-2xl border-2 border-dashed border-pink-200 hover:border-gray-900/30 px-6 py-12 text-center transition-colors"
          >
            <ImagePlus size={28} className="mx-auto mb-2 text-gray-400" />
            <span className="block text-sm font-semibold text-gray-900">Drop up to {MAX_PHOTOS} listing photos here</span>
            <span className="block text-xs text-gray-500 mt-1">or click to browse</span>
          </button>
        )}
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
            {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
            <img src={coverPhoto.ai?.url ?? coverPhoto.auto?.url ?? coverPhoto.originalUrl} alt="Suggested cover photo" className="w-full sm:w-48 aspect-[4/3] object-cover rounded-xl" />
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
              isCover={advice?.coverId === photo.id}
              onSelect={(v) => patch(photo.id, { selected: v })}
              onAutoEnhance={() => autoEnhanceOne(photo)}
              onAiEnhance={() => aiEnhance(photo)}
              onTidyChange={(tidy) => patch(photo.id, { tidy })}
              aiLimitReached={aiUsage.limitReached}
              onRemove={() => removePhoto(photo.id)}
              onDownload={() => saveBlob(blobFor(photo, photo.selected), downloadName(photo, photo.selected))}
              busy={autoRunning}
            />
          ))}
        </ul>
      )}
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
  onDownload,
  busy,
  aiLimitReached,
}: {
  photo: Photo;
  index: number;
  isCover: boolean;
  onSelect: (v: Version) => void;
  onAutoEnhance: () => void;
  onAiEnhance: () => void;
  onTidyChange: (tidy: boolean) => void;
  onRemove: () => void;
  onDownload: () => void;
  busy: boolean;
  aiLimitReached: boolean;
}) {
  const versions: Version[] = ["original", ...(photo.auto ? (["auto"] as const) : []), ...(photo.ai ? (["ai"] as const) : [])];
  const after = photo.selected === "ai" ? photo.ai : photo.selected === "auto" ? photo.auto : undefined;
  const working = photo.autoStatus.state === "working" || photo.aiStatus.state === "working";
  const error = photo.aiStatus.error ?? photo.autoStatus.error;

  return (
    <li className="glass-card rounded-2xl overflow-hidden flex flex-col">
      <div className="relative">
        {after ? (
          <CompareSlider beforeUrl={photo.originalUrl} afterUrl={after.url} afterLabel={photo.selected === "ai" ? (photo.ai?.tidied ? "AI enhanced + tidied" : "AI enhanced") : "Enhanced"} alt={photo.name} />
        ) : (
          <div className="relative aspect-[4/3] bg-gray-100">
            {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
            <img src={photo.originalUrl} alt={photo.name} className="absolute inset-0 w-full h-full object-contain" />
          </div>
        )}
        <span className="absolute bottom-2 left-2 w-7 h-7 rounded-full bg-gray-900 text-white text-xs font-bold flex items-center justify-center pointer-events-none">
          {index + 1}
        </span>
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
          <button type="button" onClick={onRemove} disabled={working} aria-label={`Remove ${photo.name}`} className="shrink-0 p-1 rounded-full text-gray-400 hover:bg-gold-600 hover:text-gray-900">
            <X size={15} />
          </button>
        </div>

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
            <span className="font-semibold text-gray-900">Tidy up</span> with AI enhance: removes people and loose clutter
            (blankets, clothes, bags, bottles, cables). Check the result before using it.
          </span>
        </label>

        {error && (
          <p className="flex items-start gap-1.5 text-xs text-red-700">
            <AlertCircle size={13} className="shrink-0 mt-px" /> {error}
          </p>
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
            disabled={working || aiLimitReached}
            title={aiLimitReached ? "You've used all your AI enhances this month." : undefined}
            className={`${smallButton} bg-gray-900/8 border border-gray-900/15 text-gray-900 hover:bg-gray-900/15`}>
            <Wand2 size={13} /> {photo.ai ? "Redo AI enhance" : "AI enhance"}
          </button>
          <button type="button" onClick={onDownload} disabled={working} className={`${smallButton} bg-gray-900/8 border border-gray-900/15 text-gray-900 hover:bg-gray-900/15`}>
            <Download size={13} /> Download {photo.selected === "original" ? "original" : versionLabel(photo, photo.selected)}
          </button>
        </div>
      </div>
    </li>
  );
}
