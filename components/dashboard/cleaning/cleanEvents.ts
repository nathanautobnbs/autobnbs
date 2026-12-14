// Between the dashboard's parts and the Cleaning Scheduler:
// - opening one clean's panel from a notification or alert, even when the
//   scheduler is already showing (or not mounted yet: it picks the request
//   up when it loads);
// - "a clean changed" after the bell or Activity page acted on one, so the
//   scheduler and Overview reload.

const OPEN_EVENT = "autobnbs:open-clean";
export const CLEANING_CHANGED_EVENT = "autobnbs:cleaning-changed";

let pending: string | null = null;

export function requestOpenClean(jobKey: string): void {
  pending = jobKey;
  window.dispatchEvent(new Event(OPEN_EVENT));
}

// The clean waiting to be opened, once.
export function takeOpenClean(): string | null {
  const key = pending;
  pending = null;
  return key;
}

export function onOpenClean(run: () => void): () => void {
  window.addEventListener(OPEN_EVENT, run);
  return () => window.removeEventListener(OPEN_EVENT, run);
}

export function cleaningChanged(): void {
  window.dispatchEvent(new Event(CLEANING_CHANGED_EVENT));
}

export function onCleaningChanged(run: () => void): () => void {
  window.addEventListener(CLEANING_CHANGED_EVENT, run);
  return () => window.removeEventListener(CLEANING_CHANGED_EVENT, run);
}

// The clean a dashboard link points at: ?clean=<job> (activity items,
// emails) or ?suggestion=<job> (the suggested-time email).
export const cleanOfLink = (url: URL): string | null => url.searchParams.get("clean") ?? url.searchParams.get("suggestion");
