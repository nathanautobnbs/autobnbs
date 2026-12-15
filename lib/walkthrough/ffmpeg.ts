// Server-only: video work for the Walkthrough Builder with the ffmpeg
// binary from ffmpeg-static (included in the walkthrough functions'
// bundles by next.config.mjs). Pulls a clip's first and last frames for the
// layout check, and joins the clips into one video. Rooms the host says
// connect are joined through an AI transition clip with straight cuts, so
// they play as one continuous flight; other rooms flow into each other with
// a short dissolve while moving. A photo that's a different shape from the
// video sits on a blurred, enlarged copy of itself instead of black bars.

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

// The dissolve between two rooms that don't connect, and the speed ramp
// either side of a join: the clip's speed rises to RAMP_SPEED over its last
// RAMP_OUT seconds and falls back from it over the next one's first
// RAMP_IN seconds.
export const DISSOLVE_SECONDS = 0.3;
const RAMP_SPEED = 1.6;
const RAMP_IN = 0.5;
const RAMP_OUT = 0.6;

// One piece of the video: a room's clip, or a transition between two rooms.
export type Segment = { video: Buffer; seconds: number; kind: "room" | "transition" };
// How each piece leads into the next: through a transition (a straight
// cut, on both sides of it) or a dissolve.
export type Join = "cut" | "dissolve";

// Room clips speed up into a join and out of it; transitions play as made.
function ramps(segments: Segment[], i: number): { head: number; tail: number } {
  if (segments[i].kind !== "room") return { head: 0, tail: 0 };
  return { head: i > 0 ? RAMP_IN : 0, tail: i < segments.length - 1 ? RAMP_OUT : 0 };
}

const SQUEEZE = Math.log(RAMP_SPEED) / (RAMP_SPEED - 1); // < 1

// How long a piece plays for once its ends are sped up.
function playSeconds(segments: Segment[], i: number): number {
  const { head, tail } = ramps(segments, i);
  return segments[i].seconds - (head + tail) * (1 - SQUEEZE);
}

// The whole video's length.
export function joinedSeconds(segments: Segment[], joins: Join[]): number {
  const plays = segments.map((_, i) => playSeconds(segments, i));
  return plays.reduce((a, b) => a + b, 0) - joins.filter((j) => j === "dissolve").length * DISSOLVE_SECONDS;
}

// setpts for the ramp: maps the clip's own time (T, seconds) to when it
// plays. The speed changes smoothly (linearly), so the time is a log.
function rampPts(seconds: number, h: number, e: number): string {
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

// Fits [in] inside W x H on a blurred, enlarged copy of itself, as [out].
// (A picture the video's own shape just fills it.)
export function fitOnBlur(input: string, output: string, W: number, H: number, tag: string): string {
  return (
    `[${input}]split[${tag}a][${tag}b];` +
    `[${tag}a]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},gblur=sigma=40,eq=brightness=-0.06:saturation=0.85[${tag}bg];` +
    `[${tag}b]scale=${W}:${H}:force_original_aspect_ratio=decrease[${tag}fg];` +
    `[${tag}bg][${tag}fg]overlay=(W-w)/2:(H-h)/2,setsar=1[${output}]`
  );
}

const even = (n: number) => Math.round(n / 2) * 2;

// Joins the pieces in order (see the top of this file) at `size`. No sound.
// joins[i] is how piece i leads into piece i + 1.
export async function joinClips(segments: Segment[], joins: Join[], size: { width: number; height: number }): Promise<Buffer> {
  const n = segments.length;
  if (n === 0) throw new Error("No clips to join.");
  if (joins.length !== n - 1) throw new Error("Each pair of clips needs a join.");
  // Even sizes, which H.264 needs.
  const W = even(size.width);
  const H = even(size.height);
  return inTempDir(async (dir) => {
    const inputs: string[] = [];
    for (let i = 0; i < n; i++) {
      const file = join(dir, `clip${i}.mp4`);
      await writeFile(file, segments[i].video);
      inputs.push("-i", file);
    }
    const plays = segments.map((_, i) => playSeconds(segments, i));
    const filters: string[] = [];
    segments.forEach((c, i) => {
      const { head, tail } = ramps(segments, i);
      filters.push(`[${i}:v]trim=duration=${c.seconds.toFixed(3)},setpts=PTS-STARTPTS,setpts='${rampPts(c.seconds, head, tail)}',fps=24[r${i}]`);
      filters.push(fitOnBlur(`r${i}`, `f${i}`, W, H, `b${i}`));
      filters.push(`[f${i}]format=yuv420p,trim=duration=${plays[i].toFixed(3)},setpts=PTS-STARTPTS[v${i}]`);
    });
    let last = "v0";
    let length = plays[0];
    for (let i = 1; i < n; i++) {
      const out = i === n - 1 ? "vout" : `x${i}`;
      if (joins[i - 1] === "dissolve") {
        filters.push(`[${last}][v${i}]xfade=transition=fade:duration=${DISSOLVE_SECONDS}:offset=${(length - DISSOLVE_SECONDS).toFixed(3)}[${out}]`);
        length += plays[i] - DISSOLVE_SECONDS;
      } else {
        filters.push(`[${last}][v${i}]concat=n=2:v=1:a=0[${out}]`);
        length += plays[i];
      }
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
      300_000
    );
    return readFile(output);
  });
}

// A still (JPEG) fitted to W x H on its own blurred copy: a transition's
// last frame when the next photo is a different shape, so the transition
// lands exactly on how that room's clip is shown.
export async function fitStill(image: Buffer, size: { width: number; height: number }): Promise<Buffer> {
  const W = even(size.width);
  const H = even(size.height);
  return inTempDir(async (dir) => {
    const input = join(dir, "in.png");
    const output = join(dir, "out.jpg");
    await writeFile(input, image);
    await run(["-i", input, "-filter_complex", fitOnBlur("0:v", "o", W, H, "s"), "-map", "[o]", "-frames:v", "1", "-q:v", "2", "-y", output]);
    return readFile(output);
  });
}

// Frames from a clip at the given fractions of its length (PNG).
export async function framesAt(video: Buffer, fractions: number[]): Promise<Buffer[]> {
  const info = await clipInfo(video);
  return inTempDir(async (dir) => {
    const input = join(dir, "clip.mp4");
    await writeFile(input, video);
    const out: Buffer[] = [];
    for (let i = 0; i < fractions.length; i++) {
      const f = fractions[i];
      const file = join(dir, `f${i}.png`);
      await run(["-ss", (info.seconds * f).toFixed(3), "-i", input, "-frames:v", "1", "-y", file]);
      out.push(await readFile(file));
    }
    return out;
  });
}
