// Server-only: the Image Refinery's optional AI steps. AI enhance edits the
// photo with BytePlus Seedream; photo advice goes through Vercel's AI
// Gateway.

import sharp from "sharp";
import { BytePlusAccountError, MissingApiKeyError, seedreamEdit } from "@/lib/ai/byteplus";
import { generateJson, type ContentPart } from "@/lib/ai/gateway";
import { AI_MODELS } from "@/lib/ai/models";
import { MAX_LONG_EDGE, toDataUrl } from "./enhance";

// Accuracy is non-negotiable: Airbnb requires photos to reflect the real
// property. The model gives the photo a professional real estate look and,
// only when the host asks to tidy up, removes temporary clutter and people.
const EDIT_LOOK = `You are a professional real estate photo editor retouching a photo of a real property for its Airbnb listing. The edited photo must show exactly the same place, as it really is.

Edit it to a professional real estate photography standard:
- Bright, evenly exposed HDR-style lighting: lift the shadows and dark corners, recover blown highlights, no dark patches or harsh contrast.
- Crisp, clean white balance with slightly warm tones: whites look white, and wood, stone and fabrics keep their true colours.
- Natural, vibrant colour: richer but realistic, never oversaturated.
- Sharper detail and clarity, with gentle noise reduction.
- Straight verticals: walls, door frames, cabinets and window frames vertical, and the horizon level.
- Window pull: where a window is blown out to white, bring back the real outside view from the photo and balance it with the room. Never invent a view: if the window is dark (at night) or the view can't be seen, leave it as it is.
The result should look clearly brighter, cleaner and more inviting than the original, like a professionally shot listing photo, while staying realistic.`;

const KEEP_RULES = `- Do NOT change any sign, label or piece of text: keep it letter for letter.
- Do NOT change the view through windows, the sky, the landscape, the weather or the time of day.
- Do NOT change walls, floors, ceilings, materials, finishes or the colour of any surface beyond correcting white balance.
- Do NOT change the room layout, architecture, room size or camera position.
- Do NOT add virtual staging, extra lights, turn on lights that are off, or add fires, screen content, reflections or decorations.
- Do NOT change the framing or aspect ratio, except the minimal crop needed to straighten lines.`;

export const EDIT_INSTRUCTIONS = `${EDIT_LOOK}

Strictly forbidden:
- Do NOT add, remove, move, replace, resize or restyle any object, furniture, decor, fixture, appliance, plant, artwork, person, animal or text.
${KEEP_RULES}

When in doubt, change less. The result must look like the same photograph, professionally edited. Return only the edited photo.`;

export const TIDY_INSTRUCTIONS = `${EDIT_LOOK}

Also tidy up the room:
- Remove every person.
- Remove temporary clutter: blankets and throws left lying around, clothes, shoes, bags, bottles, cans, cups and dishes left out, food packaging, boxes, cables and chargers, phones, papers, toys and other loose personal items.
- Fill each removed area with what is naturally behind it (the continuing sofa, chair, bench top, floor or wall), matching the surrounding material and lighting exactly. Never put anything new there: no cushions, throws, decor or objects.

Keep exactly as they are, in the same place: all furniture (sofas, chairs, stools, tables, beds), all appliances including bench-top ones (coffee machines, kettles, toasters, microwaves), fixtures and fittings (lights, heat pumps, taps, switches, power points), built-in features, and decor that belongs to the property: artwork, cushions and pillows, rugs and mats, plants, vases and flowers, fruit bowls, platters, boards, chopping boards and ornaments. Keep walls, floors, ceilings, windows and views. Keep every sign and piece of text letter for letter. If you are unsure whether something is clutter or part of the property, keep it.

Strictly forbidden:
- Apart from removing the people and clutter above, do NOT add, remove, move, replace, resize or restyle any object, furniture, decor, fixture, appliance, plant, artwork, animal or text.
- The lighting, colour and clarity edits above still apply in full.
${KEEP_RULES}

The result must look like the same photograph of the same room, professionally edited and tidied. Return only the edited photo.`;

export class AiEditRejectedError extends Error {}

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
    if (err instanceof BytePlusAccountError || err instanceof MissingApiKeyError) throw err;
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
