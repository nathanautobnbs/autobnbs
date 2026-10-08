// Counts characters the way a person (and Airbnb's character counter)
// would: by grapheme, so an emoji or an accented letter counts once.
// Used on both the server (enforcing the 50-character title limit) and
// the dashboard (live counters), so the two always agree.
const segmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

export function charCount(text: string): number {
  return segmenter ? Array.from(segmenter.segment(text)).length : Array.from(text).length;
}
