// Every AI model Host Tools calls, in one place.
//
// Vercel AI Gateway (text and vision). Ids are "provider/model" as listed
// at https://vercel.com/ai-gateway/models. Vercel's free AI Gateway credit
// only covers some models; the others answer 403 "Free tier users do not
// have access to this model" until the Vercel account buys paid credits.
// Models marked "free tier" below were checked against the free credit in
// October 2026. All three need structured (JSON schema) output and image
// input.
//
// BytePlus ModelArk (video and photo edits), on the AutoBNBs Ltd account in
// Asia Pacific (Johor). Ids are the ModelArk model ids (GET /api/v3/models
// lists them); each must be activated in the ModelArk console.
export const AI_MODELS = {
  // Listing Optimiser: titles, description fields and the review.
  // Free tier. (Was anthropic/claude-sonnet-5, which needs paid credits.)
  listingOptimiser: "openai/gpt-5.2",
  // Image Refinery: picks the cover photo and the photo order.
  // Free tier. (Was anthropic/claude-sonnet-5.)
  photoAdvice: "openai/gpt-5.2",
  // Walkthrough Builder: checks each photo for people and labels the room.
  // Free tier. (Was anthropic/claude-sonnet-5.)
  walkthroughPhotoCheck: "openai/gpt-5.2",
  // AI Guest Replies: answers guests from the house info, or flags them.
  // Free tier.
  guestReplies: "openai/gpt-5.2",
  // Help chat (the "Ask a question" bubble): answers from the public help
  // pages. Not gpt-5.2/gpt-5, so visitors can't use up the paid tools' rate
  // limits; falls back only to HELP_CHAT_FALLBACK_MODELS. Free tier.
  helpChat: "openai/gpt-4.1",

  // Walkthrough Builder video: Dreamina Seedance 2.5 (BytePlus).
  walkthroughVideo: "dreamina-seedance-2-5-260628",
  // Image Refinery "AI enhance": Dola Seedream 5.0 flash (BytePlus). Tested
  // on real interior photos: brighter, cleaner light with every object and
  // the view unchanged. About 20-40s.
  imageEdit: "dola-seedream-5-0-flash-260915",
  // Used only when flash refuses a photo outright (an error, not a result).
  imageEditFallback: "dola-seedream-5-0-pro-260628",
  // AI enhance with "Tidy up": Dola Seedream 5.0 pro. Flash removed decor
  // (cushions, a fruit board), added a cushion and garbled a sign when
  // tidying; pro removed only people and clutter. About 2 minutes.
  imageTidy: "dola-seedream-5-0-pro-260628",
} as const;

// Tried in order when a Gateway model above is rate-limited or down
// (lib/ai/gateway.ts). Each has its own rate limit, takes JSON-schema output
// and images, and is on the free AI Gateway credit (checked 8 November
// 2026; gemini-3-flash, gemini-2.5-pro, claude-haiku-4.5, gpt-5.4 and
// gpt-5.4-mini aren't). Ordered by how well they kept to the Listing
// Optimiser's honesty rules on the same weak listing: gpt-5 as clean as
// gpt-5.2; gpt-4.1 nearly; gemini-2.5-flash added a "living area" and
// "comfortable" the host never mentioned, so it's last.
export const AI_FALLBACK_MODELS: readonly string[] = ["openai/gpt-5", "openai/gpt-4.1", "google/gemini-2.5-flash"];

// The help chat's only fallback (see helpChat above).
export const HELP_CHAT_FALLBACK_MODELS: readonly string[] = ["google/gemini-2.5-flash"];
