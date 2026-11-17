// Server-only: whether a cleaner's public link (confirm/decline, chat) may
// still show the clean. Once the clean is cancelled, marked done or its day
// has passed, the link shows nothing about it (not the address, not the
// chat, where a host may have typed a door or lockbox code).
import { supabaseRest } from "./supabase";
import { TIME_ZONE, todayIn } from "./schedule";

export type PublicJobState = "open" | "cancelled" | "done";

export async function publicJobState(jobKey: string, now = Date.now()): Promise<PublicJobState> {
  const rows = (await (
    await supabaseRest(`cleaning_jobs?job_key=eq.${encodeURIComponent(jobKey)}&select=status,done,date,property_id&limit=1`, { method: "GET" })
  ).json()) as { status: string; done: boolean; date: string; property_id: string }[];
  const job = rows[0];
  // Gone with its property or account: nothing to show.
  if (!job) return "cancelled";
  if (job.status === "cancelled") return "cancelled";
  if (job.done) return "done";
  const [property] = (await (
    await supabaseRest(`properties?id=eq.${job.property_id}&select=time_zone`, { method: "GET" })
  ).json().catch(() => [])) as { time_zone?: string | null }[];
  return job.date < todayIn(property?.time_zone || TIME_ZONE, now) ? "done" : "open";
}

export const CLOSED_TEXT: Record<Exclude<PublicJobState, "open">, { title: string; body: string }> = {
  cancelled: { title: "This clean was cancelled", body: "You don't need to do anything. Contact your host if you have questions." },
  done: { title: "This clean is finished", body: "Thanks! Contact your host directly if you need anything else." },
};
