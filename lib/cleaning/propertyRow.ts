// The properties table's columns and their mapping, shared by the
// dashboard (supabaseRepository.ts) and the server (server/store.ts).
import { DEFAULT_PROPERTY_SETTINGS, type SchedulerProperty } from "./types";

export type PropertyRow = {
  id: string;
  name: string;
  ical_url: string;
  address: string;
  notes: string;
  area: string | null;
  property_type: string | null;
  default_cleaner_id: string | null;
  last_synced_at: string | null;
  checkout_time?: string | null;
  checkin_time?: string | null;
  clean_duration_minutes?: number | null;
  backup_cleaner_id?: string | null;
  booking_mode?: string | null;
  confirm_within_hours?: number | null;
  last_sync_error?: string | null;
  time_zone?: string | null;
  sync_fail_count?: number | null;
  sync_alerted_at?: string | null;
};

export const PROPERTY_COLUMNS =
  "id,name,ical_url,address,notes,area,property_type,default_cleaner_id,last_synced_at,checkout_time,checkin_time,clean_duration_minutes,backup_cleaner_id,booking_mode,confirm_within_hours,last_sync_error,time_zone,sync_fail_count,sync_alerted_at";

// Before supabase/cleaning_reliability.sql is run, the newer columns don't
// exist; the dashboard falls back to these.
export const PROPERTY_COLUMNS_BASIC = "id,name,ical_url,address,notes,area,property_type,default_cleaner_id,last_synced_at";

export const toProperty = (p: PropertyRow): SchedulerProperty => ({
  id: p.id,
  name: p.name,
  icalUrl: p.ical_url,
  address: p.address,
  notes: p.notes,
  area: p.area ?? "",
  propertyType: p.property_type ?? "",
  defaultCleanerId: p.default_cleaner_id,
  lastSyncedAt: p.last_synced_at,
  checkoutTime: p.checkout_time ?? DEFAULT_PROPERTY_SETTINGS.checkoutTime,
  checkinTime: p.checkin_time ?? DEFAULT_PROPERTY_SETTINGS.checkinTime,
  cleanDurationMinutes: p.clean_duration_minutes ?? DEFAULT_PROPERTY_SETTINGS.cleanDurationMinutes,
  backupCleanerId: p.backup_cleaner_id ?? null,
  bookingMode: p.booking_mode === "automatic" ? "automatic" : "manual",
  confirmWithinHours: p.confirm_within_hours ?? DEFAULT_PROPERTY_SETTINGS.confirmWithinHours,
  lastSyncError: p.last_sync_error ?? null,
  timeZone: p.time_zone || DEFAULT_PROPERTY_SETTINGS.timeZone,
  syncFailCount: p.sync_fail_count ?? 0,
  syncAlertedAt: p.sync_alerted_at ?? null,
});
