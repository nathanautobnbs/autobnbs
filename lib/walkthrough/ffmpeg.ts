// Server-only: video work for the Walkthrough Builder with the ffmpeg
// binary from ffmpeg-static (included in the walkthrough functions'
// bundles by next.config.mjs). Pulls a clip's first and last frames for the
// layout check, and joins the clips into one continuous glide: each clip
// speeds up gently into the join and out of it, and a short dissolve while
// both are moving takes it straight into the next room. Nothing is made
// between rooms: every frame is from one of the host's own clips. A photo
// that's a different shape from the video sits on a blurred, enlarged copy
// of itself instead of black bars.

import { execFile } from "child_process";
import { mkdtemp, readFile, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import ffmpegPath from "ffmpeg-static";

function run(args: string[], timeoutMs = 120_000): Promise<string> {
  if (!ffmpegPath) return Promise.reject(new Error("ffmpeg isn't available on this server."));
  return new Promise((resolve, reject) => {
    execFile(ffmpegPath as string, ["-hide_banner", "-nostdin", ...args], { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 }, (err, _stdout, stderr) => {
      if (err) reject(new Error(`ffmpeg failed: ${String(stderr).split("\n").slice(-4).join(" ").slice(0, 400)}`));
      else resolve(String(stderr));
    });
  });
}

async function inTempDir<T>(work: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "walkthrough-"));
  try {
    return await work(dir);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export type ClipInfo = { first: Buffer; last: Buffer; seconds: number; width: number; height: number };

// The clip's first and last frames (PNG), its length and size.
export async function clipInfo(video: Buffer): Promise<ClipInfo> {
  return inTempDir(async (dir) => {
    const input = join(dir, "clip.mp4");
    await writeFile(input, video);
    const log = await run(["-i", input, "-frames:v", "1", "-y", join(dir, "first.png")]);
    await run(["-sseof", "-0.25", "-i", input, "-update", "1", "-y", join(dir, "last.png")]);
    const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(log);
    const size = /Video: .*?, (\d{2,5})x(\d{2,5})/.exec(log);
    if (!d || !size) throw new Error("Couldn't read the clip.");
    return {
      first: await readFile(join(dir, "first.png")),
      last: await readFile(join(dir, "last.png")),
      seconds: Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]),
      width: Number(size[1]),
      height: Number(size[2]),
    };
  });
}

// ---------- Joining ----------

// The dissolve between two clips, and the speed ramp either side of it:
// the clip's speed rises to RAMP_SPEED over its last RAMP_OUT seconds and
// falls back from it over the next clip's first RAMP_IN seconds.
export const DISSOLVE_SECONDS = 0.3;
const RAMP_SPEED = 1.6;
const RAMP_IN = 0.5;
const RAMP_OUT = 0.6;
const SQUEEZE = Math.log(RAMP_SPEED) / (RAMP_SPEED - 1); // < 1

// How long a clip of `seconds` plays for once its ends are sped up.
export function rampedSeconds(seconds: number, first: boolean, last: boolean): number {
  const head = first ? 0 : RAMP_IN;
  const tail = last ? 0 : RAMP_OUT;
  return seconds - (head + tail) * (1 - SQUEEZE);
}

// The whole video's length.
export function joinedSeconds(clipSeconds: number[]): number {
  const n = clipSeconds.length;
  const plays = clipSeconds.map((s, i) => rampedSeconds(s, i === 0, i === n - 1));
  return plays.reduce((a, b) => a + b, 0) - Math.max(0, n - 1) * DISSOLVE_SECONDS;
}

// setpts for the ramp: maps the clip's own time (T, seconds) to when it
// plays. The speed changes smoothly (linearly), so the time is a log.
function rampPts(seconds: number, first: boolean, last: boolean): string {
  const h = first ? 0 : RAMP_IN;
  const e = last ? 0 : RAMP_OUT;
  if (h === 0 && e === 0) return "PTS";
  const k = RAMP_SPEED - 1;
  const a = seconds - e; // the tail starts here
  const H = h * SQUEEZE; // how long the head plays
  const f = (x: number) => x.toFixed(4);
  const head = h > 0 ? `(${f(h / k)})*log(${f(RAMP_SPEED)}/(${f(RAMP_SPEED)}-${f(k / h)}*T))` : "0";
  const middle = `(${f(H)}+T-${f(h)})`;
  const tail = e > 0 ? `(${f(H + a - h)}+${f(e / k)}*log(1+${f(k / e)}*(T-${f(a)})))` : middle;
  return `if(lt(T,${f(h)}),${head},if(lt(T,${f(a)}),${middle},${tail}))/TB`;
}

// Fits [input] inside W x H on a blurred, enlarged copy of itself, as
// [output]. (A clip the video's own shape just fills it.)
function fitOnBlur(input: string, output: string, W: number, H: number, tag: string): string {
  return (
    `[${input}]split[${tag}a][${tag}b];` +
    `[${tag}a]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},gblur=sigma=40,eq=brightness=-0.06:saturation=0.85[${tag}bg];` +
    `[${tag}b]scale=${W}:${H}:force_original_aspect_ratio=decrease[${tag}fg];` +
    `[${tag}bg][${tag}fg]overlay=(W-w)/2:(H-h)/2,setsar=1[${output}]`
  );
}

// Joins the clips in order (see the top of this file) at the first clip's
// size. No sound.
export async function joinClips(clips: { video: Buffer; seconds: number }[], size: { width: number; height: number }): Promise<Buffer> {
  if (clips.length === 0) throw new Error("No clips to join.");
  // Even sizes, which H.264 needs.
  const W = Math.round(size.width / 2) * 2;
  const H = Math.round(size.height / 2) * 2;
  const n = clips.length;
  return inTempDir(async (dir) => {
    const inputs: string[] = [];
    for (let i = 0; i < n; i++) {
      const file = join(dir, `clip${i}.mp4`);
      await writeFile(file, clips[i].video);
      inputs.push("-i", file);
    }
    const plays = clips.map((c, i) => rampedSeconds(c.seconds, i === 0, i === n - 1));
    const filters: string[] = [];
    clips.forEach((c, i) => {
      filters.push(`[${i}:v]trim=duration=${c.seconds.toFixed(3)},setpts=PTS-STARTPTS,setpts='${rampPts(c.seconds, i === 0, i === n - 1)}',fps=24[r${i}]`);
      filters.push(fitOnBlur(`r${i}`, `f${i}`, W, H, `b${i}`));
      filters.push(`[f${i}]format=yuv420p,trim=duration=${plays[i].toFixed(3)},setpts=PTS-STARTPTS[v${i}]`);
    });
    let last = "v0";
    let offset = 0;
    for (let i = 1; i < n; i++) {
      offset += plays[i - 1] - DISSOLVE_SECONDS;
      const out = i === n - 1 ? "vout" : `x${i}`;
      filters.push(`[${last}][v${i}]xfade=transition=fade:duration=${DISSOLVE_SECONDS}:offset=${offset.toFixed(3)}[${out}]`);
      last = out;
    }
    const output = join(dir, "walkthrough.mp4");
    await run(
      [
        ...inputs,
        "-filter_complex",
        filters.join(";"),
        "-map",
        n === 1 ? "[v0]" : "[vout]",
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "21",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "-y",
        output,
      ],
      240_000
    );
    return readFile(output);
  });
}
