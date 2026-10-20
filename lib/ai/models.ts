// Every AI model Host Tools calls through Vercel's AI Gateway, in one place.
// Ids are "provider/model" as listed at https://vercel.com/ai-gateway/models.
//
// Vercel's free AI Gateway credit only covers some models; the others
// answer 403 "Free tier users do not have access to this model" until the
// Vercel account buys paid credits. Models marked "free tier" below were
// checked against the free credit in October 2026. All three text/vision
// features need structured (JSON schema) output and image input.
export const AI_MODELS = {
  // Listing Optimiser: score, titles, description, keywords, amenities.
  // Free tier. (Was anthropic/claude-sonnet-5, which needs paid credits.)
  listingOptimiser: "openai/gpt-5.2",
  // Image Refinery: picks the cover photo and the photo order.
  // Free tier. (Was anthropic/claude-sonnet-5.)
  photoAdvice: "openai/gpt-5.2",
  // Walkthrough Builder: checks each photo for people and labels the room.
  // Free tier. (Was anthropic/claude-sonnet-5.)
  walkthroughPhotoCheck: "openai/gpt-5.2",
  // Image Refinery "AI enhance": returns an edited photo. No image-editing
  // model is in the free tier, so this one needs paid credits.
  imageEdit: "google/gemini-3.1-flash-image-preview",
} as const;
