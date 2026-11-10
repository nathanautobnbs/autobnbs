// Server-only: the Image Refinery's optional AI steps. AI enhance edits the
// photo with BytePlus Seedream; photo advice goes through Vercel's AI
// Gateway.

import sharp from "sharp";
import { BytePlusAccountError, ContentFilterError, MissingApiKeyError, seedreamEdit } from "@/lib/ai/byteplus";
import { generateJson, type ContentPart } from "@/lib/ai/gateway";
import { AI_MODELS } from "@/lib/ai/models";
import { MAX_LONG_EDGE, toDataUrl } from "./enhance";

// Accuracy is non-negotiable: Airbnb requires photos to reflect the real
// property. AI enhance changes lighting, colour, sharpness and white balance
// only; Tidy up also removes loose, movable clutter. Every prompt carries
// HONESTY_RULES, and nothing else in a prompt may ask for more.

// Applies to every edit, word for word.
export const HONESTY_RULES = `Honesty rules (these override everything else):
- Keep the room's layout, walls, windows, flooring, fixtures, furniture, views and size exactly as they are.
- Do not remove or hide permanent damage, stains, cracks, wear or marks on walls, floors, ceilings, benchtops or fixtures. Keep every scuff, chip, stain and worn patch exactly as visible as it is in the original.
- Do not add objects, furniture, decor or features that aren't there.
- Do not change the view out the windows, or what is reflected in them.
- Do not turn on lights that are off, or add glows, light beams, sunlight or light sources that aren't in the original.
- Keep the time of day. A night-time or low-light photo must still look like night: dark sky, dark windows, and no daylight anywhere.
- Do not make rooms look larger: no wider lens, no stretching, no moving walls or the camera.
- Do not change any sign, label or piece of text.`;

const EDIT_LOOK = `You are a professional real estate photo editor retouching a photo of a real property for its Airbnb listing. The edited photo must show exactly the same place, as it really is.

Adjust only lighting, colour, sharpness and white balance:
- Lighting: even, natural exposure (for night-time photos, see below). Lift shadows and dark corners and recover bright highlights, without harsh contrast.
- White balance: whites look white, and wood, stone and fabrics keep their true colours.
- Colour: natural and slightly richer, never oversaturated.
- Sharpness: crisper detail with gentle noise reduction.

Night-time or low-light photos (dark windows or sky outside, or a room lit only by its own lamps):
- Keep it looking like night. The sky and the window glass stay exactly as dark as in the original, and reflections in the glass no brighter; never lighten them or show daylight through them.
- Brighten modestly: the whole photo only a little brighter than the original, never bright and even like a daytime shot.
- The room can be a little brighter and clearer, with stronger noise reduction. Keep the warm, lamp-lit mood and natural falloff: the room is lit by its own lights, not evenly bright like a daytime shot.
- Only fittings that are glowing in the original may glow. Every downlight, pendant, lamp or fitting that is unlit in the original stays exactly as unlit: no glow, beams, flare or starburst on or around it. Lights that are on stay on, as bright as in the original or a little brighter.
- Corners and areas the lights don't reach can be lifted a little but stay darker than the lit areas.

Nothing else may change: same framing, same objects, same surfaces in the same condition.`;

export const EDIT_INSTRUCTIONS = `${EDIT_LOOK}

${HONESTY_RULES}
- Do not add, remove, move, replace, resize or restyle anything at all.
- Do not add fires, screen content, reflections or decorations.

When in doubt, change less. The result must look like the same photograph with better light and colour. Return only the edited photo.`;

export const TIDY_INSTRUCTIONS = `${EDIT_LOOK}

Also tidy up, removing only loose, movable clutter:
- personal items (phones, wallets, keys, toiletries, papers, toys, clothes and shoes), bags, cords and chargers, dishes, cups and bottles left out, laundry, and rubbish or food packaging;
- any people.
Fill each removed area with what is naturally behind it (the same sofa, bench top, floor or wall), matching the surrounding material, condition and lighting exactly, including any marks or wear on it. Never put anything new there.

Keep everything else exactly where it is: furniture, appliances (including bench-top ones), fixtures and fittings, built-in features, and the property's own decor and soft furnishings (artwork, cushions, throws and blankets on furniture, rugs, plants, vases, bowls, boards and ornaments). If you are unsure whether something is clutter or part of the property, keep it.

${HONESTY_RULES}
- Apart from removing the clutter and people above, do not add, remove, move, replace, resize or restyle anything.

The result must look like the same photograph of the same room, with better light and the loose clutter gone. Return only the edited photo.`;

export class AiEditRejectedError extends Error {}

// How alike two photos' layouts are, from -1 to 1: a correlation of small,
// blurred greyscale copies, each normalised so brightness and contrast
// changes don't count. Genuine edits of the same photo (including Tidy up
// and night-time brightening) scored 0.85 to 1 in testing; different rooms
// scored 0.23 or less, and an edit where the model invented a whole new room
// scored -0.37.
const SCENE_W = 48;
const SCENE_H = 36;
const MIN_SCENE_MATCH = 0.6;

async function layout(image: Buffer): Promise<Float64Array> {
  const raw = await sharp(image).rotate().resize(SCENE_W, SCENE_H, { fit: "fill" }).greyscale().blur(1).raw().toBuffer();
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

export async function sceneMatch(a: Buffer, b: Buffer): Promise<number> {
  const [x, y] = await Promise.all([layout(a), layout(b)]);
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += x[i] * y[i];
  return sum / x.length;
}

// Seedream works at a fixed pixel count; asking for the photo's own aspect
// ratio at about this size keeps the framing (1536x1152 was tested).
const EDIT_PIXELS = 1536 * 1152;

function editSize(width: number, height: number): string {
  const ratio = width / height;
  const w = Math.round(Math.sqrt(EDIT_PIXELS * ratio));
  return `${w}x${Math.round(w / ratio)}`;
}

// Pro takes about 2 minutes, flash well under 1. Together these stay
// inside the route's 300s limit.
const FLASH_TIMEOUT_MS = 80_000;
const PRO_TIMEOUT_MS = 210_000;

// Tidy up always uses pro. Otherwise flash first, and pro only when flash
// refuses the photo with an error (pro is slower and dearer); account
// problems aren't retried.
async function editPhoto(imageDataUrl: string, size: string, tidy: boolean): Promise<Buffer> {
  if (tidy) {
    return seedreamEdit({ model: AI_MODELS.imageTidy, prompt: TIDY_INSTRUCTIONS, imageDataUrl, size, timeoutMs: PRO_TIMEOUT_MS });
  }
  const edit = (model: string, timeoutMs: number) => seedreamEdit({ model, prompt: EDIT_INSTRUCTIONS, imageDataUrl, size, timeoutMs });
  try {
    return await edit(AI_MODELS.imageEdit, FLASH_TIMEOUT_MS);
  } catch (err) {
    if (err instanceof BytePlusAccountError || err instanceof MissingApiKeyError || err instanceof ContentFilterError) throw err;
    console.warn(`AI enhance: ${AI_MODELS.imageEdit} failed, trying ${AI_MODELS.imageEditFallback}:`, err);
    return edit(AI_MODELS.imageEditFallback, PRO_TIMEOUT_MS);
  }
}

// Runs the AI edit, then checks the result still has the photo's shape (a
// changed aspect ratio means the model reframed or invented content) and
// sizes it like the auto-enhanced photos. `tidy` also removes temporary
// clutter and people.
export async function aiEnhance(input: Buffer, opts: { tidy?: boolean } = {}): Promise<{ jpeg: Buffer; width: number; height: number }> {
  const source = await toDataUrl(input, 1536, 90);
  const edited = await editPhoto(source.url, editSize(source.width, source.height), !!opts.tidy);

  const meta = await sharp(edited).metadata();
  if (!meta.width || !meta.height) throw new Error("The AI returned an unreadable image.");
  const sourceRatio = source.width / source.height;
  const editedRatio = meta.width / meta.height;
  if (Math.abs(editedRatio - sourceRatio) / sourceRatio > 0.05) {
    throw new AiEditRejectedError(
      "The AI changed the photo's framing, so the result was discarded to keep your photo accurate. Try again or use Auto enhance."
    );
  }
  // Same shape but a different picture: the model replaced the room.
  const match = await sceneMatch(input, edited);
  if (match < MIN_SCENE_MATCH) {
    console.warn(`AI enhance: result discarded, scene match ${match.toFixed(2)}`);
    throw new AiEditRejectedError(
      "The AI changed too much of the photo, so the result was discarded to keep your photo accurate. Try again or use Auto enhance."
    );
  }

  const original = await sharp(input).rotate().metadata();
  const originalLong = Math.max(original.width ?? 0, original.height ?? 0) || MAX_LONG_EDGE;
  const { data, info } = await sharp(edited)
    .resize({
      width: Math.min(MAX_LONG_EDGE, originalLong),
      height: Math.min(MAX_LONG_EDGE, originalLong),
      fit: "inside",
    })
    .toColourspace("srgb")
    .jpeg({ quality: 90, mozjpeg: true, chromaSubsampling: "4:4:4" })
    .toBuffer({ resolveWithObject: true });
  return { jpeg: data, width: info.width, height: info.height };
}

export type PhotoAdvice = {
  cover: { index: number; reason: string };
  order: number[]; // every photo index exactly once, best first
  orderReason: string;
};

// Asks a vision model for the best cover photo and a recommended order.
// `thumbs` are small JPEG data URLs in upload order.
export async function photoAdvice(thumbs: string[]): Promise<PhotoAdvice> {
  const content: ContentPart[] = [
    {
      type: "text",
      text: `These are ${thumbs.length} photos from one Airbnb listing, numbered 1 to ${thumbs.length} in upload order.`,
    },
  ];
  thumbs.forEach((url, i) => {
    content.push({ type: "text", text: `Photo ${i + 1}:` });
    content.push({ type: "image_url", image_url: { url } });
  });
  content.push({
    type: "text",
    text: `1. Pick the best cover photo: the one most likely to make a guest click in search results (bright, sharp, uncluttered, shows the property's strongest feature, works as a small thumbnail). Give a one-line reason, specific to what's in the photo.
2. Recommend an order for all ${thumbs.length} photos the way strong Airbnb listings flow: cover first, then the main living spaces, kitchen and dining, bedrooms, bathrooms, then outdoor areas, views and the neighbourhood, with weaker or repetitive shots last. Include every photo number exactly once.
3. In one sentence, explain the order.`,
  });

  const out = await generateJson<{ cover: { photo: number; reason: string }; order: number[]; orderReason: string }>({
    name: "photo_advice",
    model: AI_MODELS.photoAdvice,
    system:
      "You are an expert Airbnb listing photographer and conversion specialist. Judge only what is visible in the photos. Be specific and brief.",
    temperature: 0.2,
    user: content,
    schema: {
      type: "object",
      properties: {
        cover: {
          type: "object",
          properties: { photo: { type: "integer" }, reason: { type: "string" } },
          required: ["photo", "reason"],
          additionalProperties: false,
        },
        order: { type: "array", items: { type: "integer" } },
        orderReason: { type: "string" },
      },
      required: ["cover", "order", "orderReason"],
      additionalProperties: false,
    },
  });

  const n = thumbs.length;
  const valid = (p: unknown) => Number.isInteger(p) && (p as number) >= 1 && (p as number) <= n;
  if (!valid(out.cover?.photo)) throw new Error("The advice came back incomplete. Try again.");
  const cover = out.cover.photo - 1;

  // Make the order a clean permutation: cover first, no duplicates or
  // unknown numbers, and any photo the model left out kept in upload order.
  const seen = new Set<number>([cover]);
  const order = [cover];
  for (const p of out.order ?? []) {
    if (valid(p) && !seen.has(p - 1)) {
      seen.add(p - 1);
      order.push(p - 1);
    }
  }
  for (let i = 0; i < n; i++) if (!seen.has(i)) order.push(i);

  return { cover: { index: cover, reason: out.cover.reason?.trim() ?? "" }, order, orderReason: out.orderReason?.trim() ?? "" };
}
