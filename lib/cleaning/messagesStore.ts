// Server-only: host <-> cleaner chat messages (cleaning_messages).
// Functions taking `as` run as that signed-in host, so RLS limits them to
// jobs the host owns. Without it they use the secret key, for the cleaner
// side, where the job id comes from a signed link.

import type { ChatMessage, ChatThread, UnreadSummary } from "./types";
import { fetchResponsesForJob } from "./responsesStore";
import { JOB_ID_RE, jobIdList, supabaseRest, validJobIds, type AsUser } from "./supabase";

type Row = {
  id: number;
  job_id: string;
  sender: "host" | "cleaner";
  name: string;
  message: string;
  sent_at: string;
  read_at: string | null;
};

const toMessage = (row: Row): ChatMessage => ({
  id: row.id,
  sender: row.sender,
  name: row.name,
  message: row.message,
  sentAt: row.sent_at,
  readAt: row.read_at,
});

export async function insertMessage(
  m: {
    jobId: string;
    sender: "host" | "cleaner";
    name: string;
    message: string;
  },
  as?: AsUser
): Promise<ChatMessage> {
  const res = await supabaseRest(
    "cleaning_messages",
    {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ job_id: m.jobId, sender: m.sender, name: m.name, message: m.message }),
    },
    as
  );
  const [row] = (await res.json()) as Row[];
  return toMessage(row);
}

// The whole conversation for one job: any confirm/decline responses (shown
// first) and the chat messages, oldest first.
export async function fetchThread(jobId: string, as?: AsUser): Promise<ChatThread> {
  if (!JOB_ID_RE.test(jobId)) return { responses: [], messages: [] };
  const params = new URLSearchParams({
    select: "id,job_id,sender,name,message,sent_at,read_at",
    job_id: `eq.${jobId}`,
    order: "sent_at.asc,id.asc",
    limit: "500",
  });
  const [responses, rows] = await Promise.all([
    fetchResponsesForJob(jobId, as),
    supabaseRest(`cleaning_messages?${params}`, { method: "GET" }, as).then((r) => r.json() as Promise<Row[]>),
  ]);
  return { responses, messages: rows.map(toMessage) };
}

// Unread cleaner messages for the given jobs: a count per job plus who
// sent the newest one (for the dashboard's banner).
export async function fetchUnread(jobIds: string[], as: AsUser): Promise<Record<string, UnreadSummary>> {
  const ids = validJobIds(jobIds);
  if (ids.length === 0) return {};
  const params = new URLSearchParams({
    select: "job_id,name,sent_at",
    job_id: jobIdList(ids),
    sender: "eq.cleaner",
    read_at: "is.null",
    order: "sent_at.desc",
    limit: "1000",
  });
  const rows = (await (await supabaseRest(`cleaning_messages?${params}`, { method: "GET" }, as)).json()) as Pick<
    Row,
    "job_id" | "name" | "sent_at"
  >[];

  const unread: Record<string, UnreadSummary> = {};
  for (const row of rows) {
    const entry = unread[row.job_id];
    if (entry) entry.count += 1;
    // Newest first, so the first row seen per job is its latest message.
    else unread[row.job_id] = { count: 1, latestName: row.name, latestAt: row.sent_at };
  }
  return unread;
}

// Called when the host opens a job's chat.
export async function markCleanerMessagesRead(jobId: string, as: AsUser): Promise<void> {
  if (!JOB_ID_RE.test(jobId)) return;
  const params = new URLSearchParams({ job_id: `eq.${jobId}`, sender: "eq.cleaner", read_at: "is.null" });
  await supabaseRest(
    `cleaning_messages?${params}`,
    {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ read_at: new Date().toISOString() }),
    },
    as
  );
}

// Whether the signed-in host owns a job (its property or manual job is
// theirs), checked before anything is emailed on its behalf.
export async function ownsJob(jobId: string, as: AsUser): Promise<boolean> {
  if (!JOB_ID_RE.test(jobId)) return false;
  const res = await supabaseRest("rpc/owns_job", { method: "POST", body: JSON.stringify({ p_job_id: jobId }) }, as);
  return (await res.json()) === true;
}
