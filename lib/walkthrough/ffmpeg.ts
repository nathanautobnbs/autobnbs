// Server-only: video work for the Walkthrough Builder with the ffmpeg
// binary from ffmpeg-static (included in the walkthrough functions'
// bundles by next.config.mjs). Pulls a clip's first and last frames for the
// layout check, and joins the clips into one continuous glide: each clip
// speeds up gently into the join and out of it, and a short dissolve while
// both are moving takes it straight into the next room. Nothing is made
// between rooms: every frame is from one of the host's own clips. Optional
// background music is made here too (see MUSIC).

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

// How long a clip of `seconds` plays for once its ends are sped up.
export function rampedSeconds(seconds: number, first: boolean, last: boolean): number {
  const squeeze = Math.log(RAMP_SPEED) / (RAMP_SPEED - 1); // < 1
  const head = first ? 0 : RAMP_IN;
  const tail = last ? 0 : RAMP_OUT;
  return seconds - (head + tail) * (1 - squeeze);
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
  const k = RAMP_SPEED - 1;
  const h = first ? 0 : RAMP_IN;
  const e = last ? 0 : RAMP_OUT;
  const a = seconds - e; // the tail starts here
  const H = (h * Math.log(RAMP_SPEED)) / k; // how long the head plays
  const f = (x: number) => x.toFixed(4);
  const head = h > 0 ? `(${f(h / k)})*log(${f(RAMP_SPEED)}/(${f(RAMP_SPEED)}-${f(k / h)}*T))` : "0";
  const middle = `(${f(H)}+T-${f(h)})`;
  const tail = e > 0 ? `(${f(H + a - h)}+${f(e / k)}*log(1+${f(k / e)}*(T-${f(a)})))` : middle;
  return `if(lt(T,${f(h)}),${head},if(lt(T,${f(a)}),${middle},${tail}))/TB`;
}

// Joins the clips in order (see the top of this file), at the first clip's
// size (others are fitted inside it, never cropped). With music, adds that
// track under it; otherwise no sound.
export async function joinClips(
  clips: { video: Buffer; seconds: number }[],
  size: { width: number; height: number },
  music: MusicTrack | null = null
): Promise<Buffer> {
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
    const filters = clips.map(
      (c, i) =>
        `[${i}:v]trim=duration=${c.seconds.toFixed(3)},setpts=PTS-STARTPTS,setpts='${rampPts(c.seconds, i === 0, i === n - 1)}',fps=24,` +
        `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,format=yuv420p,` +
        `trim=duration=${plays[i].toFixed(3)},setpts=PTS-STARTPTS[v${i}]`
    );
    let last = "v0";
    let offset = 0;
    for (let i = 1; i < n; i++) {
      offset += plays[i - 1] - DISSOLVE_SECONDS;
      const out = i === n - 1 ? "vout" : `x${i}`;
      filters.push(`[${last}][v${i}]xfade=transition=fade:duration=${DISSOLVE_SECONDS}:offset=${offset.toFixed(3)}[${out}]`);
      last = out;
    }
    const total = joinedSeconds(clips.map((c) => c.seconds));
    if (music) filters.push(musicFilter(music, total, "aout"));
    const output = join(dir, "walkthrough.mp4");
    await run(
      [
        ...inputs,
        "-filter_complex",
        filters.join(";"),
        "-map",
        n === 1 ? "[v0]" : "[vout]",
        ...(music ? ["-map", "[aout]", "-c:a", "aac", "-b:a", "128k", "-shortest"] : ["-an"]),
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

// ---------- Music ----------
//
// Calm background tracks, made here from plain sine tones (soft chords
// that change every few seconds), so they're ours and free to use: no
// licence, nothing to download. The host picks one, or none.

export const MUSIC_TRACKS = ["calm", "warm", "bright"] as const;
export type MusicTrack = (typeof MUSIC_TRACKS)[number];

export function parseMusic(value: unknown): MusicTrack | null {
  return typeof value === "string" && (MUSIC_TRACKS as readonly string[]).includes(value) ? (value as MusicTrack) : null;
}

// Four chords each (MIDI notes, bass first), and how each track sounds.
const TRACKS: Record<MusicTrack, { chords: number[][]; bar: number; brightness: number; sparkle: boolean }> = {
  // C major 7, A minor 7, F major 7, G6
  calm: { chords: [[36, 55, 59, 64, 67], [33, 55, 60, 64, 69], [29, 57, 60, 64, 65], [31, 55, 59, 62, 64]], bar: 5, brightness: 1600, sparkle: false },
  // F major 9, D minor 7, B flat major 7, C sus
  warm: { chords: [[29, 57, 60, 64, 67], [26, 57, 60, 62, 65], [34, 57, 62, 65, 69], [36, 55, 60, 65, 67]], bar: 4, brightness: 1300, sparkle: false },
  // G add 9, E minor 7, C major 7, D6, with a soft high arpeggio
  bright: { chords: [[31, 59, 62, 67, 69], [28, 59, 62, 64, 67], [36, 59, 64, 67, 71], [38, 57, 62, 66, 71]], bar: 4, brightness: 2600, sparkle: true },
};

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

// One channel of a track (detune makes the two channels differ slightly).
function musicExpr(t: (typeof TRACKS)[MusicTrack], detune: number): string {
  const L = t.bar;
  const X = 1.5; // chord crossfade
  // Voices A and B take turns (A the even chords, B the odd), each fading
  // in and out, so a chord change is a smooth crossfade.
  const env = (shift: number) => {
    const tau = `mod(t+${X / 2}-${shift}+${4 * L},${2 * L})`;
    return `pow(sin(PI/2*clip(${tau}/${X},0,1)),2)*pow(cos(PI/2*clip((${tau}-${L})/${X},0,1)),2)`;
  };
  const index = (shift: number, odd: number) => `mod(2*floor((t+${X / 2}-${shift}+${4 * L})/${2 * L})+${odd},4)`;
  const pick = (reg: number, note: number) =>
    t.chords.reduceRight<string>((acc, chord, i) => (acc ? `if(eq(ld(${reg}),${i}),${(hz(chord[note]) * detune).toFixed(3)},${acc})` : (hz(chord[note]) * detune).toFixed(3)), "");
  const tone = (f: string, amp: number) => `${amp}*(sin(2*PI*${f}*t)+0.3*sin(4*PI*${f}*t)+0.08*sin(6*PI*${f}*t))`;
  const voice = (reg: number, envReg: number) => {
    const parts = [tone(pick(reg, 0), 0.22)]; // bass
    for (let k = 1; k < 5; k++) parts.push(tone(pick(reg, k), 0.1));
    return `ld(${envReg})*(${parts.join("+")})`;
  };
  let expr = `st(0,${index(0, 0)})+st(1,${env(0)})+st(2,${index(L, 1)})+st(3,${env(L)})`;
  expr = `0*(${expr})+${voice(0, 1)}+${voice(2, 3)}`;
  if (t.sparkle) {
    // A note of the current chord every half second, an octave up, decaying.
    expr += `+0.05*exp(-5*mod(t,0.5))*sin(2*PI*if(lt(ld(1),0.5),${pick(2, 0)},${pick(0, 0)})*${(Math.pow(2, 3) * 1).toFixed(0)}*t)`;
  }
  // Slow swell.
  return `(${expr})*(0.85+0.15*sin(2*PI*t/${3 * L}))`;
}

// A filter making `seconds` of the track as [label].
function musicFilter(track: MusicTrack, seconds: number, label: string): string {
  const t = TRACKS[track];
  const d = seconds.toFixed(3);
  const fadeOut = Math.max(0, seconds - 2.5).toFixed(3);
  return (
    `aevalsrc=exprs='${musicExpr(t, 1)}|${musicExpr(t, 1.004)}':c=stereo:s=44100:d=${d},` +
    `lowpass=f=${t.brightness},aecho=0.8:0.6:70|110:0.25|0.18,` +
    `afade=t=in:d=1.5,afade=t=out:st=${fadeOut}:d=2.5,loudnorm=I=-26:TP=-3,aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[${label}]`
  );
}
