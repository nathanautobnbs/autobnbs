// Ported from surveyor's lib/vision.ts. One vision call per photo that
// answers both "is there a person in it?" and "which room is it?", via
// Vercel AI Gateway. The model is set in lib/ai/models.ts.
import { AI_MODELS } from "@/lib/ai/models";

const AI_GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions";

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

function authHeader(): string {
  const key = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN;
  if (!key) {
    throw new VisionCheckError("AI_GATEWAY_API_KEY is not configured.");
  }
  return `Bearer ${key}`;
}

export type PhotoCheck = {
  index: number;
  hasPerson: boolean;
  roomType: RoomType;
};

// A failure to run the check at all — distinct from a check that found a
// person. Callers must fail safe: block the submission rather than assume
// the photo is clean.
export class VisionCheckError extends Error {}

async function checkPhoto(imageUrl: string, index: number): Promise<PhotoCheck> {
  let res: Response;
  try {
    res = await fetch(AI_GATEWAY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authHeader(),
      },
      body: JSON.stringify({
        model: AI_MODELS.walkthroughPhotoCheck,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "You are screening a real estate listing photo. Answer two questions: (1) Does this photo contain any identifiable real person (a face, or a person clearly recognizable even from behind/side) — not photos, paintings, or reflections of people, and not pets? (2) What single room/space type best describes this photo?",
              },
              { type: "image_url", image_url: { url: imageUrl } },
            ],
          },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "photo_check",
            strict: true,
            schema: {
              type: "object",
              properties: {
                has_person: { type: "boolean" },
                room_type: { type: "string", enum: [...ROOM_TYPES] },
              },
              required: ["has_person", "room_type"],
              additionalProperties: false,
            },
          },
        },
      }),
    });
  } catch (err) {
    if (err instanceof VisionCheckError) throw err;
    throw new VisionCheckError(err instanceof Error ? err.message : "Vision check request failed.");
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new VisionCheckError(`Vision check failed (${res.status}): ${body.slice(0, 200)}`);
  }

  const data = await res.json();
  const raw = data?.choices?.[0]?.message?.content;
  if (typeof raw !== "string") {
    throw new VisionCheckError("Vision check returned an unexpected response.");
  }

  let parsed: { has_person?: unknown; room_type?: unknown };
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new VisionCheckError("Vision check returned malformed JSON.");
  }

  const roomType = ROOM_TYPES.includes(parsed.room_type as RoomType)
    ? (parsed.room_type as RoomType)
    : "other";

  return { index, hasPerson: parsed.has_person === true, roomType };
}

// Throws VisionCheckError if ANY check fails outright — an unverifiable
// photo is treated as unsafe to submit, not silently skipped.
export async function checkPhotos(imageUrls: string[]): Promise<PhotoCheck[]> {
  return Promise.all(imageUrls.map((url, i) => checkPhoto(url, i)));
}

// Stable sort by room type — photos of the same type keep upload order.
export function orderByRoomType(checks: PhotoCheck[]): PhotoCheck[] {
  return [...checks].sort((a, b) => {
    const diff = ROOM_ORDER_PRIORITY[a.roomType] - ROOM_ORDER_PRIORITY[b.roomType];
    return diff !== 0 ? diff : a.index - b.index;
  });
}
