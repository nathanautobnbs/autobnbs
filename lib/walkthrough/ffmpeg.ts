// Server-only: video work for the Walkthrough Builder with the ffmpeg
// binary from ffmpeg-static (included in the walkthrough functions'
// bundles by next.config.mjs). Pulls a clip's first and last frames for the
// layout check, and joins the clips with a plain fade through black.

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

// Joins the clips in order with a fade through black between each, at the
// first clip's size (others are fitted inside it, never cropped). No sound.
export async function joinClips(clips: { video: Buffer; seconds: number }[], fadeSeconds: number, size: { width: number; height: number }): Promise<Buffer> {
  if (clips.length === 0) throw new Error("No clips to join.");
  // Even sizes, which H.264 needs.
  const W = Math.round(size.width / 2) * 2;
  const H = Math.round(size.height / 2) * 2;
  return inTempDir(async (dir) => {
    const inputs: string[] = [];
    for (let i = 0; i < clips.length; i++) {
      const file = join(dir, `clip${i}.mp4`);
      await writeFile(file, clips[i].video);
      inputs.push("-i", file);
    }
    const filters = clips.map(
      (c, i) =>
        `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=24,format=yuv420p,trim=duration=${c.seconds.toFixed(3)},setpts=PTS-STARTPTS[v${i}]`
    );
    let last = "v0";
    let offset = 0;
    for (let i = 1; i < clips.length; i++) {
      offset += clips[i - 1].seconds - fadeSeconds;
      const out = i === clips.length - 1 ? "out" : `x${i}`;
      filters.push(`[${last}][v${i}]xfade=transition=fadeblack:duration=${fadeSeconds}:offset=${offset.toFixed(3)}[${out}]`);
      last = out;
    }
    const output = join(dir, "walkthrough.mp4");
    await run(
      [
        ...inputs,
        "-filter_complex",
        filters.join(";"),
        "-map",
        clips.length === 1 ? "[v0]" : "[out]",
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
