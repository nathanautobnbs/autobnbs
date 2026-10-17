"use client";

import { localStorageRepository } from "@/lib/cleaning/repository";
import { supabaseCleaningRepository } from "@/lib/cleaning/supabaseRepository";
import type { JobStatus } from "@/lib/cleaning/types";
import { LEGACY_GUEST_REPLIES_KEYS, supabaseGuestRepliesRepository } from "@/lib/guest-replies/repository";
import { defaultSettings, emptyHouseInfo, type AISettings, type HouseInfo } from "@/lib/guest-replies/types";
import { LEGACY_LISTING_DRAFT_KEY, supabaseListingDraftRepository } from "@/lib/listing/draftRepository";
import { currentUserId } from "@/lib/supabase/browser";

// Before accounts, the dashboard kept everything in this browser's
// localStorage. The first time a host opens the dashboard after logging
// in, anything saved here is copied into their account, but only if the
// account is still empty, so nothing already saved there is overwritten.
// The localStorage copy is left in place as a backup; a flag stops it
// being imported again (into this or any other account).

const IMPORTED_FLAG = "autobnbs.accounts.browserDataImportedTo";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOB_ID_RE = /^[\w:-]{1,120}$/;

export type ImportResult =
  | { status: "nothing" | "skipped" }
  // skippedProperties: left out because the plan covers fewer (the
  // database refuses properties beyond the plan).
  | { status: "imported"; skippedProperties: number };

const NOTHING: ImportResult = { status: "nothing" };

function readRaw<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function markImported(userId: string): void {
  try {
    window.localStorage.setItem(IMPORTED_FLAG, userId);
  } catch {
    // Storage blocked: there was nothing readable to import anyway.
  }
}

// Runs a batch of saves a few at a time.
async function inChunks<T>(items: T[], save: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += 10) await Promise.all(items.slice(i, i + 10).map(save));
}

// One run per page load, however many times the dashboard mounts.
let running: Promise<ImportResult> | null = null;

// propertyLimit: how many properties the plan covers.
export function importBrowserData(propertyLimit: number): Promise<ImportResult> {
  running ??= runImport(propertyLimit).catch((err) => {
    running = null;
    throw err;
  });
  return running;
}

async function runImport(propertyLimit: number): Promise<ImportResult> {
  try {
    if (window.localStorage.getItem(IMPORTED_FLAG)) return NOTHING;
  } catch {
    return NOTHING;
  }
  const userId = await currentUserId();

  const local = await localStorageRepository.load();
  const houseInfo = readRaw<Record<string, HouseInfo>>(LEGACY_GUEST_REPLIES_KEYS.houseInfo) ?? {};
  const settings = readRaw<Record<string, AISettings>>(LEGACY_GUEST_REPLIES_KEYS.settings) ?? {};
  const draft = readRaw<Record<string, unknown>>(LEGACY_LISTING_DRAFT_KEY);

  const hasData =
    !!local.host ||
    local.properties.length > 0 ||
    local.cleaners.length > 0 ||
    local.manualJobs.length > 0 ||
    Object.keys(local.statuses).length > 0 ||
    Object.keys(houseInfo).length > 0 ||
    Object.keys(settings).length > 0 ||
    !!draft;
  if (!hasData) {
    markImported(userId);
    return NOTHING;
  }

  const existing = await supabaseCleaningRepository.load();
  const existingDraft = await supabaseListingDraftRepository.load();
  if (existing.host || existing.properties.length > 0 || existing.cleaners.length > 0 || existingDraft) {
    markImported(userId);
    return { status: "skipped" };
  }

  const repo = supabaseCleaningRepository;
  if (local.host) await repo.saveHost(local.host);

  // Cleaners first, so properties and manual jobs can point at them. IDs
  // are kept, so job ids (and any cleaner replies filed under them) match.
  const cleaners = local.cleaners.filter((c) => UUID_RE.test(c.id) && c.name.trim());
  const cleanerIds = new Set(cleaners.map((c) => c.id));
  await inChunks(cleaners, (c) => repo.saveCleaner(c));

  const valid = local.properties.filter((p) => UUID_RE.test(p.id) && p.name.trim());
  const properties = valid.slice(0, Math.max(0, propertyLimit));
  const propertyIds = new Set(properties.map((p) => p.id));
  for (const p of properties) {
    // One at a time, so they keep their order (the dashboard sorts by when
    // each was added).
    await repo.saveProperty({
      ...p,
      defaultCleanerId: p.defaultCleanerId && cleanerIds.has(p.defaultCleanerId) ? p.defaultCleanerId : null,
    });
  }
  await inChunks(
    Object.entries(local.bookings).filter(([id]) => propertyIds.has(id)),
    ([id, bookings]) => repo.replaceBookings(id, bookings)
  );

  const manualJobs = local.manualJobs.filter((j) => UUID_RE.test(j.id) && propertyIds.has(j.propertyId));
  await inChunks(manualJobs, (j) =>
    repo.saveManualJob({ ...j, cleanerId: j.cleanerId && cleanerIds.has(j.cleanerId) ? j.cleanerId : null })
  );

  const statuses = Object.values(local.statuses).filter((s): s is JobStatus => !!s && JOB_ID_RE.test(s.jobId));
  await inChunks(statuses, (s) => repo.saveJobStatus(s));

  const guests = supabaseGuestRepliesRepository;
  await inChunks(Object.entries(houseInfo), ([propertyId, info]) =>
    guests.saveHouseInfo({ ...emptyHouseInfo(propertyId), ...info, propertyId })
  );
  await inChunks(Object.entries(settings), ([propertyId, saved]) => {
    const defaults = defaultSettings(propertyId);
    return guests.saveSettings({ ...defaults, ...saved, propertyId, quietHours: { ...defaults.quietHours, ...saved.quietHours } });
  });

  if (draft) {
    await supabaseListingDraftRepository.save({
      title: "",
      description: "",
      amenities: "",
      propertyType: "",
      location: "",
      suits: "",
      tone: null,
      ...draft,
    });
  }

  markImported(userId);
  return { status: "imported", skippedProperties: valid.length - properties.length };
}
