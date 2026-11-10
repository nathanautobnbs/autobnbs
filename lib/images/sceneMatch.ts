// Server-only: how alike two pictures' layouts are, from -1 to 1. Used to
// catch an AI result that has turned into a different scene: an Image
// Refinery edit (lib/images/ai.ts) or a Walkthrough Builder clip
// (lib/walkthrough/jobs.ts).
//
// A correlation of small, blurred greyscale copies, each normalised so
// brightness and contrast changes don't count. In testing (November 2026):
// genuine photo edits of the same room scored 0.85 to 1, different rooms of
// the same house 0.23 or less, and an edit where the model invented a whole
// new room -0.37.

import sharp from "sharp";

const W = 48;
const H = 36;

async function layout(image: Buffer): Promise<Float64Array> {
  const raw = await sharp(image).rotate().resize(W, H, { fit: "fill" }).greyscale().blur(1).raw().toBuffer();
  const v = Float64Array.from(raw);
  const mean = v.reduce((s, x) => s + x, 0) / v.length;
  let sq = 0;
  for (let i = 0; i < v.length; i++) {
    v[i] -= mean;
    sq += v[i] * v[i];
  }
  const sd = Math.sqrt(sq / v.length) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= sd;
  return v;
}

const correlate = (x: Float64Array, y: Float64Array) => {
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += x[i] * y[i];
  return sum / x.length;
};

export async function sceneMatch(a: Buffer, b: Buffer): Promise<number> {
  const [x, y] = await Promise.all([layout(a), layout(b)]);
  return correlate(x, y);
}

// For a video frame after a camera move (a push-in, pan or drift): the best
// match between the frame and the photo, or a part of it (zoomed in up to
// 1.5x, anywhere in the photo). A move inside the room matches one of
// them; a different room matches none.
export async function movedSceneMatch(photo: Buffer, frame: Buffer): Promise<number> {
  const { data, info } = await sharp(photo).rotate().resize(480, 480, { fit: "inside" }).toBuffer({ resolveWithObject: true });
  const target = await layout(frame);
  let best = -1;
  for (const f of [1, 0.9, 0.8, 0.7]) {
    const w = Math.round(info.width * f);
    const h = Math.round(info.height * f);
    const spots = f === 1 ? [[0.5, 0.5]] : [[0.5, 0.5], [0, 0.5], [1, 0.5], [0.5, 0], [0.5, 1], [0, 0], [1, 0], [0, 1], [1, 1]];
    for (const [fx, fy] of spots) {
      const crop = await sharp(data)
        .extract({ left: Math.round((info.width - w) * fx), top: Math.round((info.height - h) * fy), width: w, height: h })
        .toBuffer();
      best = Math.max(best, correlate(await layout(crop), target));
    }
  }
  return best;
}
