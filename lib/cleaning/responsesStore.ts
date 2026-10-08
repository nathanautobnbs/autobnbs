// Server-only: uses SUPABASE_SECRET_KEY. Never import from a client component.
//
// Talks to Supabase's REST API (PostgREST) directly rather than through
// supabase-js. New-style secret keys (sb_secret_…) go in the `apikey`
// header only — they aren't JWTs, so not `Authorization: Bearer`.

import type { CleanerResponse } from "./types";

export class SupabaseNotConfiguredError extends Error {}

const JOB_ID_RE = /^[\w:-]{1,120}$/;
const TIMEOUT_MS = 8000;

function config(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new SupabaseNotConfiguredError("NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY is missing.");
  }
  return { url, key };
}

export function isSupabaseConfigured(): boolean {
  return !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.SUPABASE_SECRET_KEY;
}

async function rest(path: string, init: RequestInit): Promise<Response> {
  const { url, key } = config();
  const res = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, "Content-Type": "application/json", ...init.headers },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Supabase ${init.method ?? "GET"} ${path.split("?")[0]} failed (${res.status}): ${body.slice(0, 200)}`);
  }
  return res;
}

export async function saveCleaningResponse(r: {
  jobId: string;
  action: "confirm" | "decline";
  message: string;
  cleanerName: string;
}): Promise<void> {
  await rest("cleaning_responses", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      job_id: r.jobId,
      action: r.action,
      message: r.message,
      cleaner_name: r.cleanerName,
    }),
  });
}

// Latest response per job, keyed by job id. Job ids are validated before
// they go into the query, so nothing needs escaping inside the quotes.
export async function fetchLatestResponses(jobIds: string[]): Promise<Record<string, CleanerResponse>> {
  const ids = Array.from(new Set(jobIds)).filter((id) => JOB_ID_RE.test(id));
  if (ids.length === 0) return {};

  const params = new URLSearchParams({
    select: "job_id,action,message,cleaner_name,responded_at",
    job_id: `in.(${ids.map((id) => `"${id}"`).join(",")})`,
    order: "responded_at.desc",
  });
  const res = await rest(`cleaning_responses?${params}`, { method: "GET" });
  const rows = (await res.json()) as {
    job_id: string;
    action: "confirm" | "decline";
    message: string;
    cleaner_name: string;
    responded_at: string;
  }[];

  const latest: Record<string, CleanerResponse> = {};
  for (const row of rows) {
    // Rows arrive newest first, so the first one seen per job wins.
    if (latest[row.job_id]) continue;
    latest[row.job_id] = {
      action: row.action,
      message: row.message,
      cleanerName: row.cleaner_name,
      respondedAt: row.responded_at,
    };
  }
  return latest;
}
