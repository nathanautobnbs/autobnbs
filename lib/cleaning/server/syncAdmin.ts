// Server-only, for /admin: properties whose calendar sync is failing
// (lib/cleaning/syncHealth.ts), with their host and recent sync results.
import { supabaseRest } from "../supabase";

export type FailingSync = {
  propertyId: string;
  propertyName: string;
  hostEmail: string;
  failsInARow: number;
  alertedAt: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  // The latest error type from the sync log (calendar_syncs).
  errorType: string | null;
};

async function get<T>(path: string): Promise<T[]> {
  return (await (await supabaseRest(path, { method: "GET" })).json()) as T[];
}

export async function failingSyncs(): Promise<FailingSync[]> {
  const props = await get<{
    id: string;
    user_id: string;
    name: string;
    last_synced_at: string | null;
    last_sync_error: string | null;
    sync_fail_count: number;
    sync_alerted_at: string | null;
  }>(
    "properties?ical_url=neq.&or=(sync_alerted_at.not.is.null,sync_fail_count.gte.3)&select=id,user_id,name,last_synced_at,last_sync_error,sync_fail_count,sync_alerted_at&order=sync_alerted_at.asc.nullslast&limit=200"
  );
  if (props.length === 0) return [];
  const ids = props.map((p) => p.id).join(",");
  const users = Array.from(new Set(props.map((p) => p.user_id))).join(",");
  const [hosts, logs] = await Promise.all([
    get<{ id: string; email: string }>(`profiles?id=in.(${users})&select=id,email`),
    get<{ property_id: string; error_type: string | null }>(
      `calendar_syncs?property_id=in.(${ids})&ok=is.false&select=property_id,error_type&order=synced_at.desc&limit=1000`
    ),
  ]);
  return props.map((p) => ({
    propertyId: p.id,
    propertyName: p.name,
    hostEmail: hosts.find((h) => h.id === p.user_id)?.email ?? "",
    failsInARow: p.sync_fail_count,
    alertedAt: p.sync_alerted_at,
    lastSyncedAt: p.last_synced_at,
    lastError: p.last_sync_error,
    errorType: logs.find((l) => l.property_id === p.id)?.error_type ?? null,
  }));
}
