// How many minutes each thing Host Tools does would have taken by hand,
// for the "Time saved" estimate on the Reports page. Edit these to change
// the estimate: the live month uses them straight away, and each saved
// monthly report keeps the numbers it was saved with, so past months never
// change. Safe to import from the browser.

export const TIME_SAVED_MINUTES = {
  // Arranging a clean: working out the date, messaging the cleaner, chasing a reply.
  cleanScheduled: 15,
  // Reading and answering one guest message.
  guestMessage: 5,
  // Shooting and editing a walkthrough video.
  walkthroughVideo: 120,
  // Rewriting a listing's title, description and amenities.
  listingOptimisation: 30,
  // Editing one photo.
  photoEnhanced: 5,
} as const;

export type TimeSavedRates = { [K in keyof typeof TIME_SAVED_MINUTES]: number };

// The working shown under the estimate, in this order.
export const TIME_SAVED_LINES: { key: keyof TimeSavedRates; one: string; many: string }[] = [
  { key: "cleanScheduled", one: "clean scheduled", many: "cleans scheduled" },
  { key: "guestMessage", one: "guest message answered", many: "guest messages answered" },
  { key: "walkthroughVideo", one: "walkthrough video", many: "walkthrough videos" },
  { key: "listingOptimisation", one: "listing optimisation", many: "listing optimisations" },
  { key: "photoEnhanced", one: "photo enhanced", many: "photos enhanced" },
];
