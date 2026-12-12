// Server-only: cleaner confirm/decline responses (cleaning_responses).
// Cleaners' responses are saved with the secret key; hosts read them as
// themselves, so RLS only returns responses to jobs they own.

import type { CleanerResponse } from "./types";
import { JOB_ID_RE, jobIdList, supabaseRest, validJobIds, type AsUser } from "./supabase";

export { isSupabaseConfigured, SupabaseNotConfiguredError } from "./supabase";

type Row = {
  job_id: string;
  action: "confirm" | "decline";
  message: string;
  cleaner_name: string;
  responded_at: string;
};

const SELECT = "job_id,action,message,cleaner_name,responded_at";

const toResponse = (row: Row): CleanerResponse => ({
  action: row.action,
  message: row.message,
  cleanerName: row.cleaner_name,
  respondedAt: row.responded_at,
});

export async function saveCleaningResponse(r: {
  jobId: string;
  action: "confirm" | "decline";
  message: string;
  cleanerName: string;
}): Promise<void> {
  await supabaseRest("cleaning_responses", {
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

// Latest response per job, keyed by job id.
export async function fetchLatestResponses(jobIds: string[], as: AsUser): Promise<Record<string, CleanerResponse>> {
  const ids = validJobIds(jobIds);
  if (ids.length === 0) return {};

  const params = new URLSearchParams({ select: SELECT, job_id: jobIdList(ids), order: "responded_at.desc" });
  const rows = (await (await supabaseRest(`cleaning_responses?${params}`, { method: "GET" }, as)).json()) as Row[];

  const latest: Record<string, CleanerResponse> = {};
  for (const row of rows) {
    // Rows arrive newest first, so the first one seen per job wins.
    if (!latest[row.job_id]) latest[row.job_id] = toResponse(row);
  }
  return latest;
}

// Every response for one job, oldest first (shown at the top of its chat).
// `as` is the host; the cleaner's own chat page reads it with the secret key.
export async function fetchResponsesForJob(jobId: string, as?: AsUser): Promise<CleanerResponse[]> {
  if (!JOB_ID_RE.test(jobId)) return [];
  const params = new URLSearchParams({ select: SELECT, job_id: `eq.${jobId}`, order: "responded_at.asc" });
  const rows = (await (await supabaseRest(`cleaning_responses?${params}`, { method: "GET" }, as)).json()) as Row[];
  return rows.map(toResponse);
}
