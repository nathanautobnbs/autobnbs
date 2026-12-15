// Server-only: one walkthrough video, from the host's photos to the
// finished file. Each photo becomes its own clip (lib/walkthrough/seedance.ts);
// the clips are checked, then joined into one continuous glide, with the
// host's choice of music or none (lib/walkthrough/ffmpeg.ts).
//
// The job lives in walkthrough_jobs (supabase/walkthrough_clips.sql). It's
// moved along by whoever gets its lease: the background worker
// (/api/walkthrough/drive, which hands over to a fresh copy of itself until
// the video is done), the dashboard's status checks while the host
// watches, and the hourly cron if both stop. So it finishes, and the host
// is emailed, even if they leave the page.
//
// Layout check: a clip's first and last frames must still be the photo's
// room (lib/images/sceneMatch.ts). A clip that drifts into a different
// scene, fails or is refused is made again once, then left out; retries
// are free. If fewer than two clips are left, the whole video fails and
// doesn't count towards the month's videos.

import { randomUUID } from "crypto";
import { BytePlusAccountError, ContentFilterError } from "@/lib/ai/byteplus";
import { finishWalkthroughJob, type UsageTicket } from "@/lib/billing/serverUsage";
import { buildHostAlertEmail, buildHostAlertText } from "@/lib/cleaning/jobEmail";
import { supabaseRest } from "@/lib/cleaning/supabase";
import { isEmailConfigured, sendEmail } from "@/lib/email/send";
import { recordActivity, toolLink } from "@/lib/activity/record";
import { movedSceneMatch } from "@/lib/images/sceneMatch";
import { deleteMediaFiles, deleteMediaFolder, downloadMedia, uploadMedia } from "@/lib/supabase/storage";
import { clipInfo, joinClips, parseMusic, type MusicTrack } from "./ffmpeg";
import { CLIP_SECONDS, WALKTHROUGH_MIN_PHOTOS, checkSeedanceTaskStatus, startClip } from "./seedance";

// A clip's first or last frame scoring below this (movedSceneMatch, which
// allows for the camera's push-in or pan) is a different scene. In testing:
// push-ins and pans of the photo scored 0.96 or more, a clip that cut to
// another room 0.32, and the closest pair of different rooms in one house
// 0.48.
export const MIN_CLIP_MATCH = 0.7;
// Each clip is made at most this many times.
const MAX_ATTEMPTS = 2;
// A clip still not finished after this is treated as failed.
const CLIP_TIMEOUT_MS = 20 * 60 * 1000;
// A whole video still not finished after this fails (and is refunded).
const JOB_TIMEOUT_MS = 90 * 60 * 1000;
const LEASE_MS = 5 * 60 * 1000;

export type Clip = {
  photo: string; // storage path of the photo
  taskId: string | null; // the BytePlus task making it now; null while waiting to start
  attempts: number;
  startedAt: string | null;
  state: "waiting" | "running" | "ok" | "dropped";
  reason?: "drift" | "failed" | "filtered";
  // Layout check scores [first frame, last frame], one pair per finished attempt.
  scores?: number[][];
  seconds?: number;
  width?: number;
  height?: number;
  startErrors?: number;
};

export type JobRow = {
  task_id: string;
  user_id: string;
  property_id: string | null;
  month: string;
  status: "running" | "succeeded" | "failed";
  created_at: string;
  clips: Clip[] | null;
  lease_until: string | null;
  notified_at: string | null;
  error: string | null;
  video_path: string | null;
};

const COLUMNS = "task_id,user_id,property_id,month,status,created_at,clips,lease_until,notified_at,error,video_path";

export const newJobId = () => `wt-${randomUUID()}`;
export const jobFolder = (userId: string, propertyId: string, jobId: string) => `${userId}/${propertyId}/videos/${jobId}`;

const jobFilter = (jobId: string) => `walkthrough_jobs?task_id=eq.${encodeURIComponent(jobId)}`;

export async function loadJob(jobId: string, userId?: string): Promise<JobRow | null> {
  const owner = userId ? `&user_id=eq.${userId}` : "";
  const res = await supabaseRest(`${jobFilter(jobId)}${owner}&select=${COLUMNS}`, { method: "GET" });
  return ((await res.json()) as JobRow[])[0] ?? null;
}

async function saveJob(jobId: string, patch: Partial<JobRow>): Promise<void> {
  await supabaseRest(jobFilter(jobId), { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(patch) });
}

export async function createJob(ticket: UsageTicket, jobId: string, propertyId: string, clips: Clip[], music: MusicTrack | null): Promise<void> {
  const insert = (withMusic: boolean) =>
    supabaseRest("walkthrough_jobs", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        task_id: jobId,
        user_id: ticket.userId,
        month: ticket.month,
        property_id: propertyId,
        clips,
        ...(withMusic && music ? { music } : {}),
      }),
    });
  try {
    await insert(true);
  } catch (err) {
    // Before the music column exists (supabase/walkthrough_clips.sql), the
    // video is still made, without music.
    if (!music || !/music/i.test(String(err))) throw err;
    console.error("walkthrough_jobs has no music column yet: making the video without music.", err);
    await insert(false);
  }
}

// The music the host chose, or null (none, or no music column yet).
async function jobMusic(jobId: string): Promise<MusicTrack | null> {
  try {
    const res = await supabaseRest(`${jobFilter(jobId)}&select=music`, { method: "GET" });
    return parseMusic(((await res.json()) as { music: unknown }[])[0]?.music);
  } catch {
    return null;
  }
}

// Takes the job for `ms` if no one else has it (one update, so two can't
// both get it). Null if it's taken, finished or not this kind of job.
async function claim(jobId: string, ms: number): Promise<JobRow | null> {
  const now = new Date().toISOString();
  const res = await supabaseRest(
    `${jobFilter(jobId)}&status=eq.running&clips=not.is.null&or=(lease_until.is.null,lease_until.lt.${encodeURIComponent(now)})&select=${COLUMNS}`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ lease_until: new Date(Date.now() + ms).toISOString() }),
    }
  );
  return ((await res.json()) as JobRow[])[0] ?? null;
}

const toDataUri = (jpeg: Buffer) => `data:image/jpeg;base64,${jpeg.toString("base64")}`;

class JobFailed extends Error {}

// Starts a clip (again). False if BytePlus is busy or unreachable, to try on the next step.
async function start(clip: Clip): Promise<void> {
  try {
    clip.taskId = await startClip(toDataUri(await downloadMedia(clip.photo)));
    clip.attempts++;
    clip.startedAt = new Date().toISOString();
    clip.state = "running";
  } catch (err) {
    if (err instanceof BytePlusAccountError) {
      throw new JobFailed("Video generation is temporarily unavailable. Please try again later.");
    }
    if (err instanceof ContentFilterError) {
      clip.state = "dropped";
      clip.reason = "filtered";
      return;
    }
    console.warn(`Walkthrough clip ${clip.photo} didn't start:`, err);
    clip.startErrors = (clip.startErrors ?? 0) + 1;
    if (clip.startErrors >= 6) {
      clip.state = "dropped";
      clip.reason = "failed";
    }
  }
}

// Made again if it has a try left, otherwise left out.
function retryOrDrop(clip: Clip, reason: NonNullable<Clip["reason"]>) {
  clip.taskId = null;
  if (clip.attempts < MAX_ATTEMPTS) {
    clip.state = "waiting";
  } else {
    clip.state = "dropped";
    clip.reason = reason;
  }
}

async function fetchVideo(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`Fetching a clip failed (${res.status}).`);
  return Buffer.from(await res.arrayBuffer());
}

// One running clip: done, still going, or to be made again.
async function checkClip(clip: Clip): Promise<void> {
  const status = await checkSeedanceTaskStatus(clip.taskId!);
  if (status.status === "succeeded" && status.videoUrl) {
    const [video, photo] = await Promise.all([fetchVideo(status.videoUrl), downloadMedia(clip.photo)]);
    const info = await clipInfo(video);
    const scores = [await movedSceneMatch(photo, info.first), await movedSceneMatch(photo, info.last)].map((s) => Math.round(s * 1000) / 1000);
    clip.scores = [...(clip.scores ?? []), scores];
    if (Math.min(...scores) >= MIN_CLIP_MATCH) {
      Object.assign(clip, { state: "ok", seconds: info.seconds, width: info.width, height: info.height });
    } else {
      console.warn(`Walkthrough clip ${clip.photo} drifted from its photo (${scores.join(", ")}).`);
      retryOrDrop(clip, "drift");
    }
    return;
  }
  if (["failed", "expired", "cancelled"].includes(status.status)) {
    const filtered = /SensitiveContent|ContentFilter|Moderation|RiskControl|PolicyViolation/i.test(status.error ?? "");
    console.warn(`Walkthrough clip ${clip.photo} failed: ${status.error ?? status.status}`);
    retryOrDrop(clip, filtered ? "filtered" : "failed");
    return;
  }
  if (Date.now() - new Date(clip.startedAt ?? 0).getTime() > CLIP_TIMEOUT_MS) retryOrDrop(clip, "failed");
}

// Joins the kept clips and saves the video. Throws to be tried again.
async function finishVideo(job: JobRow, clips: Clip[]): Promise<string> {
  const videos = await Promise.all(
    clips.map(async (c) => {
      const status = await checkSeedanceTaskStatus(c.taskId!);
      if (!status.videoUrl) throw new Error("A finished clip has no video.");
      return { video: await fetchVideo(status.videoUrl), seconds: c.seconds ?? CLIP_SECONDS };
    })
  );
  const joined = await joinClips(videos, { width: clips[0].width ?? 1280, height: clips[0].height ?? 720 }, await jobMusic(job.task_id));
  const path = `${jobFolder(job.user_id, job.property_id!, job.task_id)}/walkthrough.mp4`;
  await uploadMedia(path, new Uint8Array(joined).buffer as ArrayBuffer, "video/mp4");
  return path;
}

async function fail(job: JobRow, message: string): Promise<void> {
  const refunded = await finishWalkthroughJob(job.user_id, job.task_id, "failed").catch((err) => {
    console.error(`Refunding walkthrough ${job.task_id} failed:`, err);
    return false;
  });
  const error = `${message}${refunded ? " It doesn't count towards this month's videos." : ""}`;
  await saveJob(job.task_id, { error, lease_until: null });
  // No video to keep, so the photos go too.
  if (job.property_id) await deleteMediaFolder(jobFolder(job.user_id, job.property_id, job.task_id)).catch(() => {});
  await notify({ ...job, status: "failed", error }).catch((err) => console.error(`Walkthrough ${job.task_id} email failed:`, err));
}

// One pass over the job. Returns true once it has finished (either way).
async function step(job: JobRow): Promise<boolean> {
  const clips = job.clips!;
  try {
    if (Date.now() - new Date(job.created_at).getTime() > JOB_TIMEOUT_MS) {
      throw new JobFailed("Your walkthrough took too long to make.");
    }
    for (const clip of clips) {
      if (clip.state === "waiting") await start(clip);
      else if (clip.state === "running") {
        await checkClip(clip).catch((err) => console.warn(`Checking walkthrough clip ${clip.photo} failed (will retry):`, err));
      }
    }
    await saveJob(job.task_id, { clips });
    if (clips.some((c) => c.state === "waiting" || c.state === "running")) return false;

    const kept = clips.filter((c) => c.state === "ok");
    if (kept.length < WALKTHROUGH_MIN_PHOTOS) {
      throw new JobFailed(
        clips.some((c) => c.reason === "filtered")
          ? "The AI's safety filter wouldn't animate enough of these photos to make a video."
          : clips.some((c) => c.reason === "drift")
            ? "The AI couldn't make clips that matched enough of your photos, so we didn't make a video that might show your property wrongly."
            : "The AI video service couldn't make clips from enough of your photos. Please try again in a few minutes."
      );
    }
    const videoPath = await finishVideo(job, kept);
    await saveJob(job.task_id, { video_path: videoPath });
    await finishWalkthroughJob(job.user_id, job.task_id, "succeeded");
    await notify({ ...job, status: "succeeded", clips, video_path: videoPath }).catch((err) =>
      console.error(`Walkthrough ${job.task_id} email failed:`, err)
    );
    return true;
  } catch (err) {
    if (err instanceof JobFailed) {
      await saveJob(job.task_id, { clips }).catch(() => {});
      await fail(job, err.message);
      return true;
    }
    // Anything else (a network blip, a failed join) is tried again next step.
    console.error(`Walkthrough ${job.task_id} step failed (will retry):`, err);
    return false;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Moves the job along if no one else is: one step, or (with budgetMs) steps
// every pauseMs until it finishes or the time is up. Returns whether it has
// finished; null if someone else has it.
export async function driveJob(jobId: string, opts: { budgetMs?: number; pauseMs?: number } = {}): Promise<boolean | null> {
  const started = Date.now();
  const job = await claim(jobId, LEASE_MS);
  if (!job) return null;
  let done = false;
  try {
    for (;;) {
      done = await step(job);
      if (done) break;
      const pause = opts.pauseMs ?? 10_000;
      if (!opts.budgetMs || Date.now() - started + pause + 60_000 > opts.budgetMs) break;
      await sleep(pause);
      await saveJob(jobId, { lease_until: new Date(Date.now() + LEASE_MS).toISOString() });
    }
  } finally {
    if (!done) await saveJob(jobId, { lease_until: null }).catch(() => {});
  }
  return done;
}

// Asks the background worker to take the job. Doesn't wait for it.
export async function kickWorker(siteUrl: string, jobId: string): Promise<void> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.warn("CRON_SECRET is missing: walkthroughs only move on while the host has the page open.");
    return;
  }
  await fetch(`${siteUrl}/api/walkthrough/drive`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ id: jobId }),
    signal: AbortSignal.timeout(2500),
  }).catch(() => {
    // Timing out is expected: the worker carries on without us.
  });
}

// Videos still being made that no one is moving along (for the cron).
export async function stalledJobIds(): Promise<string[]> {
  const now = encodeURIComponent(new Date().toISOString());
  const res = await supabaseRest(
    `walkthrough_jobs?status=eq.running&clips=not.is.null&or=(lease_until.is.null,lease_until.lt.${now})&select=task_id&limit=50`,
    { method: "GET" }
  );
  return ((await res.json()) as { task_id: string }[]).map((r) => r.task_id);
}

// What the dashboard shows while it's being made.
export function jobView(job: JobRow) {
  const clips = job.clips ?? [];
  return {
    status: job.status,
    clipsTotal: clips.length,
    clipsDone: clips.filter((c) => c.state === "ok" || c.state === "dropped").length,
    // Photo numbers (from 1, in the host's order) left out of the video.
    dropped: clips.map((c, i) => (c.state === "dropped" ? i + 1 : 0)).filter(Boolean),
    error: job.error,
    hasVideo: Boolean(job.video_path),
  };
}

// Deletes a finished video: its files and its row.
export async function deleteJob(job: JobRow): Promise<void> {
  if (job.property_id) await deleteMediaFolder(jobFolder(job.user_id, job.property_id, job.task_id));
  // Older videos were kept at <user>/<property>/videos/<task id>.mp4.
  if (job.video_path) await deleteMediaFiles([job.video_path]);
  await supabaseRest(`${jobFilter(job.task_id)}&user_id=eq.${job.user_id}`, { method: "DELETE" });
}

// ---------- Email ----------

async function notify(job: JobRow): Promise<void> {
  // Once per video.
  const res = await supabaseRest(`${jobFilter(job.task_id)}&notified_at=is.null&select=task_id`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ notified_at: new Date().toISOString() }),
  });
  if (((await res.json()) as unknown[]).length === 0) return;

  const [named] = job.property_id
    ? ((await (await supabaseRest(`properties?id=eq.${job.property_id}&user_id=eq.${job.user_id}&select=name`, { method: "GET" })).json()) as { name: string }[])
    : [];
  const succeeded = job.status === "succeeded";
  await recordActivity({
    userId: job.user_id,
    propertyId: job.property_id,
    type: succeeded ? "walkthrough.ready" : "walkthrough.failed",
    title: succeeded
      ? `Walkthrough video for ${named?.name ?? "your property"} is ready`
      : `Walkthrough video for ${named?.name ?? "your property"} couldn't be made`,
    link: toolLink("walkthrough", job.property_id),
    key: `walkthrough:${job.task_id}`,
  });

  if (!isEmailConfigured()) throw new Error("RESEND_API_KEY is missing.");
  const [profile] = (await (await supabaseRest(`profiles?id=eq.${job.user_id}&select=name,email`, { method: "GET" })).json()) as {
    name: string;
    email: string;
  }[];
  if (!profile?.email) return;
  const [property] = job.property_id
    ? ((await (await supabaseRest(`properties?id=eq.${job.property_id}&user_id=eq.${job.user_id}&select=name`, { method: "GET" })).json()) as {
        name: string;
      }[])
    : [];

  const site = (process.env.SITE_URL || "https://www.autobnbs.com").replace(/\/+$/, "");
  const url = `${site}/dashboard?section=walkthrough${job.property_id ? `&property=${job.property_id}` : ""}`;
  const name = property?.name ?? "your property";
  const ok = job.status === "succeeded";
  const dropped = jobView(job).dropped;
  const alert = {
    hostName: profile.name || "there",
    tone: ok ? ("info" as const) : ("danger" as const),
    badge: ok ? "Ready" : "Couldn't be made",
    headline: ok ? `Your walkthrough video for ${name} is ready` : `Your walkthrough video for ${name} couldn't be made`,
    body: ok
      ? `your walkthrough video is ready to watch and download. Please check it matches the real property before you use it.${
          dropped.length
            ? ` Photo${dropped.length === 1 ? "" : "s"} ${dropped.join(", ")} ${dropped.length === 1 ? "was" : "were"} left out because the AI couldn't make a clip that matched ${dropped.length === 1 ? "it" : "them"}.`
            : ""
        }`
      : `we couldn't make your walkthrough video. ${job.error ?? ""} You can try again from the Walkthrough Builder.`,
    details: [["Property", name]] as [string, string][],
    buttons: [{ label: ok ? "Watch your video" : "Open the Walkthrough Builder", url }],
  };
  await sendEmail({
    to: profile.email,
    subject: alert.headline,
    html: buildHostAlertEmail(alert),
    text: buildHostAlertText(alert),
    kind: ok ? "walkthrough.ready" : "walkthrough.failed",
    audience: "host",
    userId: job.user_id,
    category: "walkthrough",
    idempotencyKey: `walkthrough-${job.task_id}`,
    siteUrl: site,
  });
}
