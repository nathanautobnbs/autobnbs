// Ported from surveyor's lib/vision.ts. One vision call for all the photos
// that answers both "is there a person in it?" and "which room is it?", via
// Vercel AI Gateway. The model is set in lib/ai/models.ts. The video plays
// the photos in the host's order; the room type is only a suggestion
// (orderByRoomType), not used to reorder them.
import { GatewayBusyError, GatewayNotConfiguredError, generateJson, type ContentPart } from "@/lib/ai/gateway";
import { AI_MODELS } from "@/lib/ai/models";

// Ordered the way a walkthrough should flow — entry/social spaces first,
// private spaces last. "other" sorts to the end rather than blocking.
export const ROOM_TYPES = [
  "entry",
  "living_room",
  "dining_room",
  "kitchen",
  "hallway",
  "bedroom",
  "bathroom",
  "outdoor",
  "other",
] as const;
export type RoomType = (typeof ROOM_TYPES)[number];

const ROOM_ORDER_PRIORITY: Record<string, number> = Object.fromEntries(
  ROOM_TYPES.map((type, i) => [type, i])
);

export type PhotoCheck = {
  index: number;
  hasPerson: boolean;
  roomType: RoomType;
};

// A failure to run the check at all — distinct from a check that found a
// person. Callers must fail safe: block the submission rather than assume
// the photo is clean. (A busy gateway throws GatewayBusyError instead, so
// the dashboard can retry.)
export class VisionCheckError extends Error {}

// One request for all the photos (numbered in upload order), through the
// gateway's retry and fallback models. Throws VisionCheckError if ANY photo
// isn't answered: an unverifiable photo is treated as unsafe to submit, not
// silently skipped.
export async function checkPhotos(imageUrls: string[]): Promise<PhotoCheck[]> {
  const n = imageUrls.length;
  const content: ContentPart[] = [
    {
      type: "text",
      text: `You are screening ${n} real estate listing photos, numbered 1 to ${n}. For each photo answer two questions: (1) Does it contain any identifiable real person (a face, or a person clearly recognisable even from behind or the side)? Not photos, paintings or reflections of people, and not pets. (2) What single room or space type best describes it? Answer for every photo, each exactly once.`,
    },
  ];
  imageUrls.forEach((url, i) => {
    content.push({ type: "text", text: `Photo ${i + 1}:` });
    content.push({ type: "image_url", image_url: { url } });
  });

  let out: { photos: { photo: number; has_person: boolean; room_type: string }[] };
  try {
    out = await generateJson({
      name: "photo_checks",
      model: AI_MODELS.walkthroughPhotoCheck,
      user: content,
      schema: {
        type: "object",
        properties: {
          photos: {
            type: "array",
            items: {
              type: "object",
              properties: {
                photo: { type: "integer" },
                has_person: { type: "boolean" },
                room_type: { type: "string", enum: [...ROOM_TYPES] },
              },
              required: ["photo", "has_person", "room_type"],
              additionalProperties: false,
            },
          },
        },
        required: ["photos"],
        additionalProperties: false,
      },
    });
  } catch (err) {
    if (err instanceof GatewayBusyError) throw err;
    if (err instanceof GatewayNotConfiguredError) throw new VisionCheckError("AI_GATEWAY_API_KEY is not configured.");
    throw new VisionCheckError(err instanceof Error ? err.message : "Vision check request failed.");
  }

  const checks: PhotoCheck[] = [];
  for (let i = 0; i < n; i++) {
    const answers = (out.photos ?? []).filter((p) => p.photo === i + 1);
    if (answers.length === 0) throw new VisionCheckError(`Vision check didn't answer for photo ${i + 1}.`);
    // Two answers for one photo: a person in either counts.
    const roomType = ROOM_TYPES.includes(answers[0].room_type as RoomType) ? (answers[0].room_type as RoomType) : "other";
    checks.push({ index: i, hasPerson: answers.some((a) => a.has_person === true), roomType });
  }
  return checks;
}

// Stable sort by room type — photos of the same type keep upload order.
export function orderByRoomType(checks: PhotoCheck[]): PhotoCheck[] {
  return [...checks].sort((a, b) => {
    const diff = ROOM_ORDER_PRIORITY[a.roomType] - ROOM_ORDER_PRIORITY[b.roomType];
    return diff !== 0 ? diff : a.index - b.index;
  });
}

// ---------- Transitions between connected rooms ----------

export type TransitionCheck = { ok: boolean; reason: string };

// Compares a transition's middle frames with the two real photos it joins:
// not ok if they show a room, hallway, doorway, opening, window, stairs,
// furniture or feature that's in neither photo (or people or text). Images
// are public URLs or data URIs. Throws VisionCheckError (or
// GatewayBusyError) if it can't tell: the caller treats that as a fail.
export async function checkTransition(photoA: string, photoB: string, frames: string[]): Promise<TransitionCheck> {
  const content: ContentPart[] = [
    {
      type: "text",
      text: `You are checking an AI-made video transition for a real estate listing. Photo A and Photo B are real photos of a home. The transition is meant to be a camera glide from the view in Photo A to the view in Photo B, moving only through space that is really there. Then come ${frames.length} frames from the middle of the transition, in order.

Answer ok = false if ANY frame shows something that is not in Photo A or Photo B and couldn't simply be the space between them as the camera moves: a different or extra room, a hallway, a doorway, door, opening, window or stairs that isn't in either photo, furniture, decor or fittings that aren't in either photo, a changed layout, a space that looks bigger, a change of lighting or time of day, people, animals or text. Parts of the two photos seen from a new angle, or the floor, walls and ceiling between the two views, are fine. Answer ok = true only if every frame is plausibly the same real space. Give a short reason either way.`,
    },
    { type: "text", text: "Photo A:" },
    { type: "image_url", image_url: { url: photoA } },
    { type: "text", text: "Photo B:" },
    { type: "image_url", image_url: { url: photoB } },
  ];
  frames.forEach((url, i) => {
    content.push({ type: "text", text: `Transition frame ${i + 1}:` });
    content.push({ type: "image_url", image_url: { url } });
  });
  try {
    const out = await generateJson<{ ok: boolean; reason: string }>({
      name: "transition_check",
      model: AI_MODELS.walkthroughPhotoCheck,
      user: content,
      schema: {
        type: "object",
        properties: { ok: { type: "boolean" }, reason: { type: "string" } },
        required: ["ok", "reason"],
        additionalProperties: false,
      },
    });
    if (typeof out?.ok !== "boolean") throw new VisionCheckError("The transition check didn't answer.");
    return { ok: out.ok, reason: String(out.reason ?? "").slice(0, 300) };
  } catch (err) {
    if (err instanceof GatewayBusyError || err instanceof VisionCheckError) throw err;
    if (err instanceof GatewayNotConfiguredError) throw new VisionCheckError("AI_GATEWAY_API_KEY is not configured.");
    throw new VisionCheckError(err instanceof Error ? err.message : "Transition check request failed.");
  }
}
